const isLocalHost = ["localhost", "127.0.0.1", "0.0.0.0", "192.168.122.245"].includes(window.location.hostname);

window.APP_CONFIG = {
    API_URL: isLocalHost
        ? "http://192.168.122.245:8080/api/v1"
        : "https://z15xvq9ed9.execute-api.eu-central-1.amazonaws.com/PROD/smart-irrigation-api/api/v1"
};