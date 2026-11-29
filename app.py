
import os
import re
import sqlite3
import uuid
import secrets
import logging
import time

from datetime import timedelta
from functools import wraps

from dotenv import load_dotenv
from PIL import Image, UnidentifiedImageError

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

from flask_wtf.csrf import CSRFProtect, CSRFError
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address

from werkzeug.security import check_password_hash


# =====================================
# VAANI: Environment Configuration
# =====================================

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

load_dotenv(os.path.join(BASE_DIR, ".env"))

APP_ENV = os.environ.get(
    "VAANI_ENV", "development"
).lower()

SECRET_KEY = os.environ.get("VAANI_SECRET_KEY")

if not SECRET_KEY:

    if APP_ENV == "production":
        raise RuntimeError(
            "VAANI_SECRET_KEY must be configured in production."
        )

    SECRET_KEY = secrets.token_hex(32)

    logging.warning(
        "Using temporary development secret key."
    )


# =====================================
# Flask Application
# =====================================

app = Flask(
    __name__,
    template_folder=os.path.join(
        BASE_DIR, "frontend", "templates"
    ),
    static_folder=os.path.join(
        BASE_DIR, "frontend", "static"
    )
)


# =====================================
# Session Configuration
# =====================================

SESSION_LIFETIME = timedelta(hours=2)

SESSION_LIFETIME_SECONDS = int(
    SESSION_LIFETIME.total_seconds()
)

app.config.update(

    SECRET_KEY=SECRET_KEY,

    MAX_CONTENT_LENGTH=5 * 1024 * 1024,

    SESSION_COOKIE_NAME="vaani_session",

    SESSION_COOKIE_HTTPONLY=True,

    SESSION_COOKIE_SAMESITE="Lax",

    SESSION_COOKIE_SECURE=(
        os.environ.get(
            "VAANI_COOKIE_SECURE",
            "true" if APP_ENV == "production" else "false"
        ).lower() == "true"
    ),

    SESSION_COOKIE_PATH="/",

    PERMANENT_SESSION_LIFETIME=SESSION_LIFETIME,

    SESSION_REFRESH_EACH_REQUEST=False
)


# =====================================
# Directories
# =====================================

DATA_DIR = os.environ.get(
    "VAANI_DATA_DIR",
    BASE_DIR
)

os.makedirs(DATA_DIR, exist_ok=True)

UPLOAD_FOLDER = os.path.join(
    DATA_DIR,
    "uploads"
)

os.makedirs(UPLOAD_FOLDER, exist_ok=True)

app.config["UPLOAD_FOLDER"] = UPLOAD_FOLDER

DATABASE_PATH = os.path.join(
    DATA_DIR,
    "vaani.db"
)


# =====================================
# Security Configuration
# =====================================

csrf = CSRFProtect(app)

limiter = Limiter(
    get_remote_address,
    app=app,
    default_limits=[],
    storage_uri=os.environ.get(
        "VAANI_LIMITER_STORAGE_URI",
        "memory://"
    )
)

ADMIN_USERNAME = os.environ.get(
    "VAANI_ADMIN_USERNAME",
    "admin"
)

ADMIN_PASSWORD_HASH = os.environ.get(
    "VAANI_ADMIN_PASSWORD_HASH",
    ""
)

VALID_STATUSES = {
    "Submitted",
    "In Progress",
    "Resolved"
}

ALLOWED_IMAGE_FORMATS = {
    "PNG": "png",
    "JPEG": "jpg",
    "WEBP": "webp"
}

MAX_IMAGE_PIXELS = 20_000_000

Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS


# =====================================
# Security Headers
# =====================================

@app.after_request
def add_security_headers(response):

    response.headers["X-Content-Type-Options"] = "nosniff"

    response.headers["X-Frame-Options"] = "DENY"

    response.headers["Referrer-Policy"] = (
        "strict-origin-when-cross-origin"
    )

    response.headers["Permissions-Policy"] = (
        "geolocation=(self), microphone=(self)"
    )

    response.headers["X-Permitted-Cross-Domain-Policies"] = "none"

    # Prevent browser caching of admin information.
    if (
        request.path.startswith("/admin")
        or request.path.startswith("/api/admin/")
    ):

        response.headers["Cache-Control"] = (
            "private, no-store, no-cache, must-revalidate"
        )

        response.headers["Pragma"] = "no-cache"

        response.headers["Expires"] = "0"

    return response


# =====================================
# Admin Session Validation
# =====================================

def is_admin_session_valid():

    if not session.get("is_admin"):
        return False

    authenticated_at = session.get(
        "admin_authenticated_at"
    )

    if not isinstance(authenticated_at, (int, float)):
        session.clear()
        return False

    current_time = time.time()

    session_age = current_time - authenticated_at

    if (
        session_age < 0
        or session_age > SESSION_LIFETIME_SECONDS
    ):

        session.clear()

        return False

    return True


# =====================================
# CSRF Error Handling
# =====================================

@app.errorhandler(CSRFError)
def handle_csrf_error(error):

    if request.path.startswith("/api/"):

        return jsonify({
            "success": False,
            "message": (
                "Security token missing or expired. "
                "Refresh the page and try again."
            )
        }), 400

    flash(
        "Your session expired. Please try again.",
        "error"
    )

    return redirect(
        url_for("admin_login")
    )


# =====================================
# Database Connection
# =====================================

def get_db_connection():

    connection = sqlite3.connect(
        DATABASE_PATH
    )

    connection.row_factory = sqlite3.Row

    return connection


# =====================================
# Database Initialization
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
# Admin Authentication Decorator
# =====================================

def admin_required(function):

    @wraps(function)
    def wrapper(*args, **kwargs):

        if not is_admin_session_valid():

            if request.path.startswith("/api/admin/"):

                return jsonify({
                    "success": False,
                    "message": "Admin authentication required."
                }), 401

            return redirect(
                url_for("admin_login")
            )

        return function(*args, **kwargs)

    return wrapper


# =====================================
# Image Validation
# =====================================

def validate_image(image):

    if not image or not image.filename:
        return None, None

    original_filename = image.filename

    if "." not in original_filename:

        raise ValueError(
            "Invalid image file."
        )

    extension = original_filename.rsplit(
        ".", 1
    )[1].lower()

    if extension not in {
        "png", "jpg", "jpeg", "webp"
    }:

        raise ValueError(
            "Only PNG, JPG, JPEG and WEBP images are allowed."
        )

    try:

        image.stream.seek(0)

        with Image.open(image.stream) as img:

            image_format = img.format

            width, height = img.size

            if image_format not in ALLOWED_IMAGE_FORMATS:

                raise ValueError(
                    "Unsupported image format."
                )

            if width <= 0 or height <= 0:

                raise ValueError(
                    "Invalid image dimensions."
                )

            if width * height > MAX_IMAGE_PIXELS:

                raise ValueError(
                    "Image dimensions are too large."
                )

            img.verify()

        if (
            image_format == "JPEG"
            and extension not in {"jpg", "jpeg"}
        ):

            raise ValueError(
                "Image extension does not match its content."
            )

        if (
            image_format == "PNG"
            and extension != "png"
        ):

            raise ValueError(
                "Image extension does not match its content."
            )

        if (
            image_format == "WEBP"
            and extension != "webp"
        ):

            raise ValueError(
                "Image extension does not match its content."
            )

        image.stream.seek(0)

        image_name = (
            f"{uuid.uuid4().hex}."
            f"{ALLOWED_IMAGE_FORMATS[image_format]}"
        )

        return image_name, image.stream

    except ValueError:

        raise

    except (
        UnidentifiedImageError,
        OSError,
        Image.DecompressionBombError
    ):

        raise ValueError(
            "The uploaded file is not a valid image."
        )

    finally:

        image.stream.seek(0)


# =====================================
# Homepage
# =====================================

@app.route("/")
def home():

    return render_template(
        "index.html"
    )


# =====================================
# Application Status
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
# Complaint Submission
# =====================================

@app.route("/api/complaints", methods=["POST"])
@csrf.exempt
@limiter.limit("10 per minute")
def submit_complaint():

    if not request.content_type or (
        "multipart/form-data" not in request.content_type
    ):

        return jsonify({
            "success": False,
            "message": "Invalid request format."
        }), 415

    description = request.form.get(
        "description", ""
    ).strip()

    category = request.form.get(
        "category", ""
    ).strip()

    mobile_number = request.form.get(
        "mobile_number", ""
    ).strip()

    latitude = request.form.get("latitude") or None

    longitude = request.form.get("longitude") or None

    if not description or not category:

        return jsonify({
            "success": False,
            "message": "Description and category are required."
        }), 400

    if len(description) > 3000 or len(category) > 100:

        return jsonify({
            "success": False,
            "message": "Input exceeds the allowed length."
        }), 400

    if not re.fullmatch(
        r"[6-9]\d{9}",
        mobile_number
    ):

        return jsonify({
            "success": False,
            "message": "Please enter a valid 10-digit mobile number."
        }), 400

    try:

        latitude = float(latitude) if latitude else None

        longitude = float(longitude) if longitude else None

        if latitude is not None and not -90 <= latitude <= 90:
            raise ValueError

        if longitude is not None and not -180 <= longitude <= 180:
            raise ValueError

    except (ValueError, TypeError):

        return jsonify({
            "success": False,
            "message": "Invalid location coordinates."
        }), 400

    image_name = None

    image = request.files.get("image")

    if image and image.filename:

        try:

            image_name, image_stream = validate_image(image)

        except ValueError as error:

            return jsonify({
                "success": False,
                "message": str(error)
            }), 400

    complaint_id = (
        "VAANI-" + uuid.uuid4().hex[:8].upper()
    )

    image_path = None

    connection = get_db_connection()

    try:

        if image_name:

            image_path = os.path.join(
                UPLOAD_FOLDER,
                image_name
            )

            with open(image_path, "xb") as output_file:

                output_file.write(
                    image_stream.read()
                )

        connection.execute("""
            INSERT INTO complaints (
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

    except (sqlite3.Error, OSError):

        connection.rollback()

        if image_path and os.path.exists(image_path):

            os.remove(image_path)

        app.logger.exception(
            "Complaint submission failed."
        )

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
# Citizen Complaint Tracking
# =====================================

@app.route("/api/track/<complaint_id>", methods=["GET"])
def track_complaint(complaint_id):

    complaint_id = complaint_id.strip().upper()

    connection = get_db_connection()

    try:

        complaint = connection.execute("""
            SELECT
                complaint_id,
                description,
                category,
                status
            FROM complaints
            WHERE complaint_id = ?
        """, (
            complaint_id,
        )).fetchone()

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
            "status": complaint["status"]
        }
    }), 200


# =====================================
# Admin-Only Image Access
# =====================================

@app.route("/admin/uploads/<path:filename>")
@admin_required
def admin_uploaded_file(filename):

    response = send_from_directory(
        UPLOAD_FOLDER,
        filename,
        conditional=False
    )

    response.headers["Cache-Control"] = (
        "private, no-store, no-cache, must-revalidate"
    )

    response.headers["Pragma"] = "no-cache"

    return response


# =====================================
# Admin Login
# =====================================

@app.route("/admin/login", methods=["GET", "POST"])
@limiter.limit(
    "5 per minute",
    methods=["POST"]
)
def admin_login():

    if is_admin_session_valid():

        return redirect(
            url_for("admin_dashboard")
        )

    # Clear an expired or invalid previous session.
    session.clear()

    if request.method == "POST":

        username = request.form.get(
            "username", ""
        ).strip()

        password = request.form.get(
            "password", ""
        )

        if (
            ADMIN_PASSWORD_HASH
            and username == ADMIN_USERNAME
            and check_password_hash(
                ADMIN_PASSWORD_HASH,
                password
            )
        ):

            # Start a fresh authenticated session.
            session.clear()

            session.permanent = True

            session["is_admin"] = True

            session["admin_username"] = username

            session["admin_authenticated_at"] = time.time()

            return redirect(
                url_for("admin_dashboard")
            )

        flash(
            "Invalid username or password.",
            "error"
        )

    return render_template(
        "admin_login.html"
    )


# =====================================
# Admin Logout
# =====================================

@app.route("/admin/logout", methods=["POST"])
@admin_required
def admin_logout():

    session.clear()

    return redirect(
        url_for("admin_login")
    )


# =====================================
# Admin Dashboard
# =====================================

@app.route("/admin/dashboard")
@admin_required
def admin_dashboard():

    return render_template(
        "admin_dashboard.html"
    )


# =====================================
# Get All Complaints
# =====================================

@app.route("/api/admin/complaints", methods=["GET"])
@admin_required
def get_all_complaints():

    connection = get_db_connection()

    try:

        complaints = connection.execute("""
            SELECT
                id,
                complaint_id,
                description,
                category,
                image,
                latitude,
                longitude,
                status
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
                url_for(
                    "admin_uploaded_file",
                    filename=complaint["image"]
                )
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
# Dashboard Statistics
# =====================================

@app.route("/api/admin/statistics", methods=["GET"])
@admin_required
def complaint_statistics():

    connection = get_db_connection()

    try:

        statistics = connection.execute("""
            SELECT
                COUNT(*) AS total,

                SUM(
                    CASE WHEN status = 'Submitted'
                    THEN 1 ELSE 0 END
                ) AS submitted,

                SUM(
                    CASE WHEN status = 'In Progress'
                    THEN 1 ELSE 0 END
                ) AS in_progress,

                SUM(
                    CASE WHEN status = 'Resolved'
                    THEN 1 ELSE 0 END
                ) AS resolved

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
# Update Complaint Status
# =====================================

@app.route(
    "/api/admin/complaints/<complaint_id>/status",
    methods=["PUT"]
)
@admin_required
def update_complaint_status(complaint_id):

    data = request.get_json(silent=True) or {}

    new_status = data.get("status", "")

    if not isinstance(new_status, str):

        new_status = ""

    new_status = new_status.strip()

    if new_status not in VALID_STATUSES:

        return jsonify({
            "success": False,
            "message": "Invalid complaint status."
        }), 400

    connection = get_db_connection()

    try:

        complaint = connection.execute("""
            SELECT
                complaint_id,
                mobile_number,
                status
            FROM complaints
            WHERE complaint_id = ?
        """, (
            complaint_id.strip().upper(),
        )).fetchone()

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
        """, (
            new_status,
            complaint["complaint_id"]
        ))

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

            app.logger.info(
                "Simulated SMS notification created for complaint %s.",
                complaint["complaint_id"]
            )

    except sqlite3.Error:

        connection.rollback()

        app.logger.exception(
            "Complaint status update failed."
        )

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
                "Simulated"
                if notification_created
                else "Not created"
            )
        }
    }), 200


# =====================================
# Notification History
# =====================================

@app.route(
    "/api/admin/notifications",
    methods=["GET"]
)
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

        app.logger.exception(
            "Notification history retrieval failed."
        )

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
# Initialize Database
# =====================================

initialize_database()


# =====================================
# Run Application
# =====================================

if __name__ == "__main__":

    app.run(
        host="127.0.0.1",
        port=5000,
        debug=(APP_ENV == "development")
    )
