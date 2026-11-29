
import os
import sqlite3
import uuid
import secrets

from functools import wraps
from dotenv import load_dotenv

from flask import (
    Flask,
    render_template,
    jsonify,
    request,
    redirect,
    url_for,
    session,
    flash,
    send_from_directory
)

from werkzeug.utils import secure_filename
from werkzeug.security import check_password_hash


# =====================================
# VAANI: Load Environment Variables
# =====================================

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

load_dotenv(os.path.join(BASE_DIR, ".env"))


# =====================================
# VAANI: Application Configuration
# =====================================

app = Flask(
    __name__,
    template_folder=os.path.join(BASE_DIR, "frontend", "templates"),
    static_folder=os.path.join(BASE_DIR, "frontend", "static")
)

app.config["SECRET_KEY"] = (
    os.environ.get("VAANI_SECRET_KEY") or secrets.token_hex(32)
)

app.config["UPLOAD_FOLDER"] = os.path.join(BASE_DIR, "uploads")
app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024

os.makedirs(app.config["UPLOAD_FOLDER"], exist_ok=True)

ALLOWED_EXTENSIONS = {"png", "jpg", "jpeg", "webp"}

ADMIN_USERNAME = os.environ.get("VAANI_ADMIN_USERNAME", "admin")
ADMIN_PASSWORD_HASH = os.environ.get("VAANI_ADMIN_PASSWORD_HASH", "")

VALID_STATUSES = {
    "Submitted",
    "In Progress",
    "Resolved"
}


# =====================================
# VAANI: Database Connection
# =====================================

def get_db_connection():

    connection = sqlite3.connect(
        os.path.join(BASE_DIR, "vaani.db")
    )

    connection.row_factory = sqlite3.Row

    return connection


# =====================================
# VAANI: Database Initialization
# =====================================

def initialize_database():

    connection = get_db_connection()

    try:

        connection.execute("""
            CREATE TABLE IF NOT EXISTS complaints (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                complaint_id TEXT UNIQUE NOT NULL,
                description TEXT NOT NULL,
                category TEXT NOT NULL,
                mobile_number TEXT,
                image TEXT,
                latitude REAL,
                longitude REAL,
                status TEXT DEFAULT 'Submitted'
            )
        """)

        # SMS Notification Simulation

        connection.execute("""
            CREATE TABLE IF NOT EXISTS notifications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                complaint_id TEXT NOT NULL,
                mobile_number TEXT NOT NULL,
                message TEXT NOT NULL,
                notification_type TEXT DEFAULT 'SMS',
                delivery_status TEXT DEFAULT 'Simulated',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Safely migrate existing databases

        columns = [
            row["name"]
            for row in connection.execute(
                "PRAGMA table_info(complaints)"
            ).fetchall()
        ]

        if "mobile_number" not in columns:

            connection.execute("""
                ALTER TABLE complaints
                ADD COLUMN mobile_number TEXT
            """)

        connection.commit()

    finally:

        connection.close()


# =====================================
# VAANI: File Validation
# =====================================

def allowed_file(filename):

    return (
        "." in filename
        and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS
    )


# =====================================
# VAANI: Admin Authentication
# =====================================

def admin_required(function):

    @wraps(function)
    def wrapper(*args, **kwargs):

        if not session.get("is_admin"):

            if request.path.startswith("/api/admin/"):

                return jsonify({
                    "success": False,
                    "message": "Admin authentication required."
                }), 401

            return redirect(url_for("admin_login"))

        return function(*args, **kwargs)

    return wrapper


# =====================================
# VAANI: Homepage
# =====================================

@app.route("/")
def home():

    return render_template("index.html")


# =====================================
# VAANI: Application Status
# =====================================

@app.route("/api/status", methods=["GET"])
def status():

    return jsonify({
        "application": "VAANI",
        "message": "Welcome to Vaani",
        "status": "Running successfully",
        "tagline": "Speak. Report. Resolve."
    })


# =====================================
# VAANI: Complaint Submission
# =====================================

@app.route("/api/complaints", methods=["POST"])
def submit_complaint():

    description = request.form.get("description", "").strip()
    category = request.form.get("category", "").strip()
    mobile_number = request.form.get("mobile_number", "").strip()

    latitude = request.form.get("latitude") or None
    longitude = request.form.get("longitude") or None

    # Validate required fields

    if not description or not category:

        return jsonify({
            "success": False,
            "message": "Description and category are required."
        }), 400

    # Validate Indian mobile number

    if (
        len(mobile_number) != 10
        or not mobile_number.isdigit()
        or mobile_number[0] not in "6789"
    ):

        return jsonify({
            "success": False,
            "message": "Please enter a valid 10-digit mobile number."
        }), 400

    # Validate location

    try:

        latitude = float(latitude) if latitude else None
        longitude = float(longitude) if longitude else None

    except (ValueError, TypeError):

        return jsonify({
            "success": False,
            "message": "Invalid location coordinates."
        }), 400

    # Validate and save image

    image_name = None
    image = request.files.get("image")

    if image and image.filename:

        if not allowed_file(image.filename):

            return jsonify({
                "success": False,
                "message": "Only PNG, JPG, JPEG and WEBP images are allowed."
            }), 400

        extension = image.filename.rsplit(".", 1)[1].lower()

        image_name = f"{uuid.uuid4().hex}.{extension}"

        image_path = os.path.join(
            app.config["UPLOAD_FOLDER"],
            secure_filename(image_name)
        )

        image.save(image_path)

    # Generate complaint ID

    complaint_id = "VAANI-" + uuid.uuid4().hex[:8].upper()

    connection = get_db_connection()

    try:

        connection.execute("""
            INSERT INTO complaints
            (
                complaint_id,
                description,
                category,
                mobile_number,
                image,
                latitude,
                longitude
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (
            complaint_id,
            description,
            category,
            mobile_number,
            image_name,
            latitude,
            longitude
        ))

        connection.commit()

    except sqlite3.Error:

        connection.rollback()

        if image_name:

            image_path = os.path.join(
                app.config["UPLOAD_FOLDER"],
                image_name
            )

            if os.path.exists(image_path):
                os.remove(image_path)

        return jsonify({
            "success": False,
            "message": "Unable to save complaint. Please try again."
        }), 500

    finally:

        connection.close()

    return jsonify({
        "success": True,
        "message": "Complaint submitted successfully!",
        "complaint_id": complaint_id
    }), 201


# =====================================
# VAANI: Complaint Tracking API
# =====================================

@app.route("/api/track/<complaint_id>", methods=["GET"])
def track_complaint(complaint_id):

    complaint_id = complaint_id.strip().upper()

    connection = get_db_connection()

    try:

        complaint = connection.execute("""
            SELECT complaint_id, description, category,
                   status, image
            FROM complaints
            WHERE complaint_id = ?
        """, (complaint_id,)).fetchone()

    finally:

        connection.close()

    if complaint is None:

        return jsonify({
            "success": False,
            "message": "Complaint not found. Please check your complaint ID."
        }), 404

    return jsonify({
        "success": True,
        "complaint": {
            "complaint_id": complaint["complaint_id"],
            "description": complaint["description"],
            "category": complaint["category"],
            "status": complaint["status"],
            "image": complaint["image"]
        }
    }), 200


# =====================================
# VAANI: Uploaded Image Access
# =====================================

@app.route("/uploads/<path:filename>")
def uploaded_file(filename):

    return send_from_directory(
        app.config["UPLOAD_FOLDER"],
        filename
    )


# =====================================
# VAANI: Admin Login
# =====================================

@app.route("/admin/login", methods=["GET", "POST"])
def admin_login():

    if session.get("is_admin"):
        return redirect(url_for("admin_dashboard"))

    if request.method == "POST":

        username = request.form.get("username", "").strip()
        password = request.form.get("password", "")

        if (
            ADMIN_PASSWORD_HASH
            and username == ADMIN_USERNAME
            and check_password_hash(ADMIN_PASSWORD_HASH, password)
        ):

            session.clear()
            session["is_admin"] = True
            session["admin_username"] = username

            return redirect(url_for("admin_dashboard"))

        flash("Invalid username or password.", "error")

    return render_template("admin_login.html")


# =====================================
# VAANI: Admin Logout
# =====================================

@app.route("/admin/logout", methods=["POST"])
@admin_required
def admin_logout():

    session.clear()

    return redirect(url_for("admin_login"))


# =====================================
# VAANI: Admin Dashboard
# =====================================

@app.route("/admin/dashboard")
@admin_required
def admin_dashboard():

    return render_template("admin_dashboard.html")


# =====================================
# VAANI: Get All Complaints
# =====================================

@app.route("/api/admin/complaints", methods=["GET"])
@admin_required
def get_all_complaints():

    connection = get_db_connection()

    try:

        complaints = connection.execute("""
            SELECT id, complaint_id, description, category,
                   image, latitude, longitude, status
            FROM complaints
            ORDER BY id DESC
        """).fetchall()

    finally:

        connection.close()

    complaint_list = []

    for complaint in complaints:

        complaint_list.append({
            "id": complaint["id"],
            "complaint_id": complaint["complaint_id"],
            "description": complaint["description"],
            "category": complaint["category"],
            "image": (
                url_for("uploaded_file", filename=complaint["image"])
                if complaint["image"] else None
            ),
            "latitude": complaint["latitude"],
            "longitude": complaint["longitude"],
            "status": complaint["status"]
        })

    return jsonify({
        "success": True,
        "complaints": complaint_list
    })


# =====================================
# VAANI: Dashboard Statistics
# =====================================

@app.route("/api/admin/statistics", methods=["GET"])
@admin_required
def complaint_statistics():

    connection = get_db_connection()

    try:

        statistics = connection.execute("""
            SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN status = 'Submitted'
                    THEN 1 ELSE 0 END) AS submitted,
                SUM(CASE WHEN status = 'In Progress'
                    THEN 1 ELSE 0 END) AS in_progress,
                SUM(CASE WHEN status = 'Resolved'
                    THEN 1 ELSE 0 END) AS resolved
            FROM complaints
        """).fetchone()

    finally:

        connection.close()

    return jsonify({
        "success": True,
        "statistics": {
            "total": statistics["total"] or 0,
            "submitted": statistics["submitted"] or 0,
            "in_progress": statistics["in_progress"] or 0,
            "resolved": statistics["resolved"] or 0
        }
    })


# =====================================
# VAANI: Update Complaint Status
# =====================================

@app.route(
    "/api/admin/complaints/<complaint_id>/status",
    methods=["PUT"]
)
@admin_required
def update_complaint_status(complaint_id):

    data = request.get_json(silent=True) or {}
    new_status = data.get("status", "").strip()

    if new_status not in VALID_STATUSES:

        return jsonify({
            "success": False,
            "message": "Invalid complaint status."
        }), 400

    connection = get_db_connection()

    try:

        complaint = connection.execute("""
            SELECT complaint_id, mobile_number, status
            FROM complaints
            WHERE complaint_id = ?
        """, (complaint_id.strip().upper(),)).fetchone()

        if complaint is None:

            return jsonify({
                "success": False,
                "message": "Complaint not found."
            }), 404

        old_status = complaint["status"]

        if old_status == new_status:

            return jsonify({
                "success": True,
                "message": "Complaint status is already up to date.",
                "complaint_id": complaint["complaint_id"],
                "status": new_status,
                "notification": None
            }), 200

        connection.execute("""
            UPDATE complaints
            SET status = ?
            WHERE complaint_id = ?
        """, (new_status, complaint["complaint_id"]))

        mobile_number = complaint["mobile_number"]
        notification_created = False

        if mobile_number:

            notification_message = (
                f"VAANI Update: Your complaint "
                f"{complaint['complaint_id']} status "
                f"has changed from {old_status} to {new_status}."
            )

            connection.execute("""
                INSERT INTO notifications (
                    complaint_id,
                    mobile_number,
                    message,
                    notification_type,
                    delivery_status
                )
                VALUES (?, ?, ?, 'SMS', 'Simulated')
            """, (
                complaint["complaint_id"],
                mobile_number,
                notification_message
            ))

            notification_created = True

        connection.commit()

        if notification_created:

            print("\n========== VAANI SMS SIMULATION ==========")
            print("Complaint ID:", complaint["complaint_id"])
            print("Mobile Number:", mobile_number)
            print("Previous Status:", old_status)
            print("New Status:", new_status)
            print("Message:", notification_message)
            print("Delivery Status: SIMULATED")
            print("==========================================\n")

    except sqlite3.Error:

        connection.rollback()

        return jsonify({
            "success": False,
            "message": "Unable to update complaint status."
        }), 500

    finally:

        connection.close()

    return jsonify({
        "success": True,
        "message": "Complaint status updated successfully.",
        "complaint_id": complaint["complaint_id"],
        "status": new_status,
        "notification": {
            "created": notification_created,
            "delivery_status": (
                "Simulated" if notification_created else "Not created"
            )
        }
    }), 200


# =====================================
# VAANI: Notification History API
# =====================================

@app.route("/api/admin/notifications", methods=["GET"])
@admin_required
def get_notification_history():

    connection = get_db_connection()

    try:

        notifications = connection.execute("""
            SELECT
                id,
                complaint_id,
                mobile_number,
                message,
                notification_type,
                delivery_status,
                created_at
            FROM notifications
            ORDER BY id DESC
        """).fetchall()

    except sqlite3.Error:

        return jsonify({
            "success": False,
            "message": "Unable to retrieve notification history."
        }), 500

    finally:

        connection.close()

    notification_list = []

    for notification in notifications:

        notification_list.append({
            "id": notification["id"],
            "complaint_id": notification["complaint_id"],
            "mobile_number": notification["mobile_number"],
            "message": notification["message"],
            "notification_type": notification["notification_type"],
            "delivery_status": notification["delivery_status"],
            "created_at": notification["created_at"]
        })

    return jsonify({
        "success": True,
        "total_notifications": len(notification_list),
        "notifications": notification_list
    }), 200


# =====================================
# VAANI: Initialize Application
# =====================================

initialize_database()


# =====================================
# VAANI: Run Application
# =====================================

if __name__ == "__main__":

    app.run(debug=True)
