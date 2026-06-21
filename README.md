# ApplyPilot AI

A full‑stack AI‑powered application that demonstrates a modern web development workflow with a **Vite‑based React frontend** and a **Python backend**. The project is scaffolded to showcase rapid prototyping, clean architecture, and easy deployment.

---

## ✨ Overview

ApplyPilot AI provides a simple platform where users can experiment with AI models directly from the browser. It includes:
- **Frontend** built with React, Vite, and modern CSS (including dark‑mode ready styling).
- **Backend** powered by Python with a `requirements.txt` for dependency management.
- Sample scripts and starter files (`start.bat`) to get the project up and running on Windows.

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|------------|
| **Frontend** | React, Vite, JavaScript (ES6+), CSS |
| **Backend** | Python 3.x, Flask (or FastAPI – add as needed) |
| **Package Management** | npm / yarn for frontend, pip for backend |
| **Version Control** | Git (ignore rules provided in `.gitignore`) |

---

## 🚀 Getting Started

### Prerequisites
- **Node.js** (>= 18) – for the frontend build.
- **Python** (>= 3.9) – for the backend.
- **Git** – to clone the repository.

### Clone the Repository
```powershell
git clone <your-repo-url>
cd "ApplyPilot AI"
```

### Install Frontend Dependencies
```powershell
cd frontend
npm install   # or `yarn install`
```

### Install Backend Dependencies
```powershell
cd ..\backend
python -m venv venv
venv\Scripts\activate   # Windows
pip install -r requirements.txt
```

### Run the Application
- **Frontend** (development mode):
```powershell
cd ..\frontend
npm run dev
```
- **Backend** (development mode):
```powershell
cd ..\backend
venv\Scripts\activate
python app.py   # adjust to your entry point
```
- **Start All Services** (Windows shortcut):
```powershell
start.bat
```

---

## 📂 Project Structure
```
ApplyPilot AI/
├─ frontend/            # React + Vite source files
│   ├─ src/            # JSX components & styles
│   ├─ vite.config.js  # Vite configuration
│   └─ index.css       # Global CSS
├─ backend/             # Python backend
│   ├─ requirements.txt
│   └─ <your_app>.py   # Main application file
├─ .gitignore           # Git ignore rules
├─ README.md            # This documentation
├─ start.bat            # Helper script to launch services on Windows
└─ .env                 # Environment variables (not tracked)
```

---

## 📜 Scripts
- **`start.bat`** – Convenience batch file that launches both frontend and backend in separate terminals (Windows only).
- **`npm run dev`** – Starts the Vite development server with hot‑module replacement.
- **`python app.py`** – Runs the Python backend (replace `app.py` with your entry point).

---

## 🤝 Contributing
Feel free to open issues or submit pull requests. Please follow these guidelines:
1. Keep code style consistent (Prettier for JS, Black for Python).
2. Add or update the `.gitignore` when new build artifacts are introduced.
3. Document any new scripts or environment variables.

---

## 📄 License
This project is licensed under the **MIT License** – see the `LICENSE` file for details.

---

*Happy coding! 🎉*
