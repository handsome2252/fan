import requests
print(requests.__version__)
print(requests.get("https://www.baidu.com").status_code)