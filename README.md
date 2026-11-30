# VAANI – Speak. Report. Resolve.

**A multilingual, voice-first civic issue reporting and tracking platform.**

VAANI helps citizens report local civic issues through voice or text, receive a unique complaint ID, and track complaint status through a simple interface.

Built for **Scaler HackOS – Build Out Loud, Round 2**.

## Problem

Many citizens face difficulties reporting local civic problems because of:
- Language barriers in English-focused reporting systems.
- Complicated forms and lengthy typing requirements.
- Limited visibility into complaint progress and resolution.

## Our Solution

VAANI provides an accessible way to submit and track civic complaints.

### Key Features

- **Multilingual voice input:** Browser-based speech recognition for English, Hindi and Telugu.
- **Text input:** Manual typing is available when voice recognition is unavailable.
- **Complaint submission:** Citizens can describe an issue, select a category and provide location details.
- **Image upload:** Attach photographs to support a complaint.
- **Unique complaint ID:** Each submitted complaint receives a tracking ID.
- **Complaint tracking:** Citizens can check the status of their complaints.
- **Admin dashboard:** Administrators can view, search, filter and manage complaints.
- **Status management:** Update complaints through Submitted, In Progress and Resolved.
- **Notification simulation:** Status-change notifications are simulated and recorded locally.

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | HTML, CSS, JavaScript |
| Backend | Python, Flask |
| Database | SQLite |
| Voice input | Browser SpeechRecognition API |
| Application server | Gunicorn |
| Containerization | Docker, Docker Compose |

## Application Workflow

1. Citizen opens VAANI.
2. Citizen speaks or types a civic issue.
3. Citizen enters the location details and optionally uploads an image.
4. VAANI generates a unique complaint ID.
5. Citizen tracks the complaint using the ID.
6. Administrator reviews the complaint and updates its status.

## Project Structure

```text
VAANI/
│
├── app.py
├── requirements.txt
├── Dockerfile
├── docker-compose.yml
├── .dockerignore
├── .gitignore
│
├── templates/
│   └── [HTML templates]
│
├── static/
│   ├── css/
│   ├── js/
│   └── [static assets]
│
└── README.md
```

## Run Locally Using Docker

### Prerequisites

- Docker Desktop installed and running.
- Git installed.

### 1. Clone the repository

```bash
git clone https://github.com/Mandeindu/VAANI.git
```

### 2. Open the project directory

```bash
cd VAANI
```

### 3. Start the application

```bash
docker compose up --build
```

### 4. Open VAANI

Visit:

```text
http://localhost:5000
```

To stop the application:

```bash
docker compose down
```

## Dependencies and Fallback Strategy

- The core application does not require paid OpenAI or Google API keys.
- Voice recognition depends on browser support and availability.
- Text input provides an alternative when speech recognition is unavailable.
- SQLite provides lightweight local data storage.
- SMS notifications are simulated and logged locally; actual telecom SMS delivery is not implemented.

## Security and Reliability

The prototype includes:
- Admin authentication.
- Password hashing.
- CSRF protection.
- Rate limiting.
- Image upload validation.
- Input validation.

## Future Enhancements

- AI-assisted complaint categorization.
- Duplicate complaint detection.
- Integration with real SMS gateways.
- Municipal and ward-level workflow integration.
- Wider language support.
- Deployment for broader public access.

These are planned enhancements and are not represented as completed features.

## Demo Video

[Watch the VAANI working prototype](https://youtu.be/-HRtbQ-Fb3I)

## GitHub Repository

[https://github.com/Mandeindu/VAANI](https://github.com/Mandeindu/VAANI)

##
