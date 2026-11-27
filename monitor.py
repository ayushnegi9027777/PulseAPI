import requests
import time
from database import get_db_connection
from contextlib import closing


def check_api(url):
    start_time = time.perf_counter()

    try:
        response = requests.get(
            url,
            timeout=10,
            allow_redirects=False,
            stream=True
        )

        with response:
            response_time = round(
                (time.perf_counter() - start_time) * 1000, 2
            )

            status_code = response.status_code
            status = "UP" if 200 <= status_code < 300 else "DOWN"

            return {
                "status_code": status_code,
                "response_time": response_time,
                "status": status,
                "error_message": None if status == "UP"
                else f"HTTP Error: {status_code}"
            }

    except requests.exceptions.RequestException as e:
        return {
            "status_code": None,
            "response_time": round(
                (time.perf_counter() - start_time) * 1000, 2
            ),
            "status": "DOWN",
            "error_message": str(e)
        }


def save_log(api_id, result):
    with closing(get_db_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                cursor.execute("""
                    INSERT INTO api_logs
                    (api_id, status_code, response_time,
                     status, error_message)
                    VALUES (%s, %s, %s, %s, %s)
                """, (
                    api_id,
                    result["status_code"],
                    result["response_time"],
                    result["status"],
                    result["error_message"]
                ))


def monitor_api(api_id, url):
    result = check_api(url)
    save_log(api_id, result)
    return result


if __name__ == "__main__":
    test_url = "https://jsonplaceholder.typicode.com/posts/1"

    print("Testing API Monitoring Engine...")
    print("API URL:", test_url)

    result = check_api(test_url)

    print("Status:", result["status"])
    print("HTTP Status Code:", result["status_code"])
    print("Response Time:", result["response_time"], "ms")
    print("Error:", result["error_message"])