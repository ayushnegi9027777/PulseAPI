
# PulseAPI - API Performance Monitor

PulseAPI is a Python-based API monitoring application designed
to track API availability, response time, HTTP status codes,
and historical performance.

## Features

- Register and manage public API endpoints
- Automatic API monitoring
- Manual API health checks
- UP and DOWN status detection
- HTTP status code tracking
- Response time measurement
- Uptime percentage calculation
- Interactive performance charts
- Historical monitoring records
- Search and status filtering
- CSV report export
- API deletion
- Environment-based database configuration
- Public URL validation

## Technology Stack

- Python
- Flask
- PostgreSQL
- HTML5
- CSS3
- JavaScript
- Chart.js
- APScheduler
- Requests
- Psycopg2

## Project Structure

    PulseAPI/
    ├── app.py
    ├── database.py
    ├── monitor.py
    ├── templates/
    │   └── index.html
    ├── static/
    │   ├── style.css
    │   └── script.js
    ├── .env.example
    ├── .gitignore
    ├── requirements.txt
    ├── schema.sql
    └── README.md

## Installation

1. Clone the repository.
2. Open the project folder in VS Code.
3. Create a virtual environment:

       python -m venv venv

4. Activate the virtual environment on Windows:

       venv\Scripts\activate

5. Install dependencies:

       pip install -r requirements.txt

6. Create a PostgreSQL database named pulseapi_db.
7. Execute schema.sql inside the database.
8. Copy .env.example to .env.
9. Enter your PostgreSQL credentials in .env.

## Run the Application

    python app.py

Open the following address in your browser:

    http://127.0.0.1:5001

## Example API Endpoints

Successful API:

    https://jsonplaceholder.typicode.com/posts/1

Failure testing API:

    https://httpbin.org/status/503

## How It Works

1. The user registers a public API endpoint.
2. The monitoring engine sends HTTP requests.
3. Response time and HTTP status are recorded.
4. Monitoring results are stored in PostgreSQL.
5. The dashboard displays performance analytics.
6. APScheduler performs periodic monitoring checks.
7. Users can export monitoring records as CSV.

## Use Cases

- API health monitoring
- Backend service performance analysis
- Website availability monitoring
- Software development and testing
- API reliability analysis

## Limitations

- Monitoring requires the application to remain running.
- Availability is calculated from recorded checks.
- Response time depends on network and server conditions.
- This project is intended for local development and learning.
- Public deployment requires additional security hardening.

## Developer

Ayush Negi

BCA - Internship Project

## Project Type

Python Full Stack Development
