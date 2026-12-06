/*
  MINI4WD 랩 센서 (ESP32)
  - 결승선 각 레인의 적외선 빔이 끊기는 순간을 기록해서 대진표 사이트(Firebase)로 보냅니다.
  - 보내는 위치: timingEvents/{VENUE_ID}/{DEVICE_ID}/events  ({ lane, ms, seq, at })
  - 레인 번호와 시간만 보내고, 어느 차인지는 사이트가 레인체인지 순서로 계산합니다.

  설정은 아래 "설정" 부분만 바꾸면 됩니다. 자세한 설명은 README.md를 보세요.
  Arduino IDE + "esp32 by Espressif Systems" 보드 패키지로 빌드합니다. (추가 라이브러리 필요 없음)
*/
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>

// ===================== 설정 =====================
const char* WIFI_SSID     = "와이파이이름";
const char* WIFI_PASSWORD = "와이파이비밀번호";

// 사이트 src/core/config.js 의 apiKey, databaseURL 과 같은 값
const char* FIREBASE_API_KEY = "AIzaSyBaogvDzhOG20urIVwtmYeW38URk9C9Vxw";
const char* DATABASE_URL     = "https://jung86-tournament-default-rtdb.asia-southeast1.firebasedatabase.app";

// 센서 전용 경기장 계정 (관리자 화면에서 이 경기장 운영 권한을 준 계정). 직접 입력하세요.
const char* SENSOR_EMAIL    = "";
const char* SENSOR_PASSWORD = "";

// 경기장 ID: 관리자 화면 계정 목록에 보이는 venueId (예: geeks)
const char* VENUE_ID  = "geeks";
// 사이트 "랩 센서" 설정의 센서 이름과 같아야 합니다.
const char* DEVICE_ID = "lane-sensor-1";

// 레인 수 (3 또는 5)와 각 레인 수신기 핀. 1번 레인부터 순서대로.
const int LANE_COUNT = 3;
const int LANE_PINS[5] = {32, 33, 25, 26, 27};
// 출발 버튼 핀 (없으면 -1). 누르면 레인 0 신호를 보내 출발 시각으로 씁니다.
const int START_PIN = 14;
// 같은 레인에서 이 시간(ms) 안에 다시 끊기면 같은 차로 보고 무시합니다.
const unsigned long DEBOUNCE_MS = 400;
// 수신기가 빔이 끊길 때 LOW 가 되면 FALLING (대부분의 적외선 빔 센서)
const int TRIGGER_EDGE = FALLING;
const int STATUS_LED = 2;
// =================================================

struct PassEvent { uint8_t lane; uint32_t ms; };
const int QUEUE_SIZE = 64;
volatile PassEvent queueBuf[QUEUE_SIZE];
volatile int queueHead = 0;
volatile int queueTail = 0;
volatile uint32_t lastTrigger[6] = {0, 0, 0, 0, 0, 0};
portMUX_TYPE queueMux = portMUX_INITIALIZER_UNLOCKED;

String idToken;
String refreshToken;
unsigned long tokenExpiresAt = 0;
uint32_t seqNo = 0;
unsigned long lastStatusAt = 0;

void IRAM_ATTR onTrigger(void* arg) {
  uint8_t lane = (uint8_t)(uintptr_t)arg;
  uint32_t now = millis();
  if (now - lastTrigger[lane] < DEBOUNCE_MS) return;
  lastTrigger[lane] = now;
  portENTER_CRITICAL_ISR(&queueMux);
  int next = (queueHead + 1) % QUEUE_SIZE;
  if (next != queueTail) {
    queueBuf[queueHead].lane = lane;
    queueBuf[queueHead].ms = now;
    queueHead = next;
  }
  portEXIT_CRITICAL_ISR(&queueMux);
}

bool popEvent(PassEvent& out) {
  bool ok = false;
  portENTER_CRITICAL(&queueMux);
  if (queueTail != queueHead) {
    out.lane = queueBuf[queueTail].lane;
    out.ms = queueBuf[queueTail].ms;
    queueTail = (queueTail + 1) % QUEUE_SIZE;
    ok = true;
  }
  portEXIT_CRITICAL(&queueMux);
  return ok;
}

// 간단한 JSON 값 꺼내기 ("key": "value" 또는 "key": 123)
String jsonValue(const String& body, const String& key) {
  int k = body.indexOf("\"" + key + "\"");
  if (k < 0) return "";
  int colon = body.indexOf(':', k);
  if (colon < 0) return "";
  int start = colon + 1;
  while (start < (int)body.length() && (body[start] == ' ' || body[start] == '\n')) start++;
  if (body[start] == '"') {
    int end = body.indexOf('"', start + 1);
    return body.substring(start + 1, end);
  }
  int end = start;
  while (end < (int)body.length() && body[end] != ',' && body[end] != '}' && body[end] != '\n') end++;
  return body.substring(start, end);
}

void makeClient(WiFiClientSecure& client) {
  // 루트 인증서를 넣지 않으면 인증서 검사를 건너뜁니다. README의 보안 안내를 보세요.
  client.setInsecure();
  client.setTimeout(8000);
}

bool signIn() {
  WiFiClientSecure client; makeClient(client);
  HTTPClient http;
  String url = String("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=") + FIREBASE_API_KEY;
  if (!http.begin(client, url)) return false;
  http.addHeader("Content-Type", "application/json");
  String body = String("{\"email\":\"") + SENSOR_EMAIL + "\",\"password\":\"" + SENSOR_PASSWORD + "\",\"returnSecureToken\":true}";
  int code = http.POST(body);
  String res = http.getString();
  http.end();
  if (code != 200) { Serial.printf("로그인 실패 %d\n", code); return false; }
  idToken = jsonValue(res, "idToken");
  refreshToken = jsonValue(res, "refreshToken");
  tokenExpiresAt = millis() + (unsigned long)(jsonValue(res, "expiresIn").toInt() - 300) * 1000UL;
  Serial.println("로그인 성공");
  return idToken.length() > 0;
}

bool refreshIdToken() {
  if (refreshToken.length() == 0) return signIn();
  WiFiClientSecure client; makeClient(client);
  HTTPClient http;
  String url = String("https://securetoken.googleapis.com/v1/token?key=") + FIREBASE_API_KEY;
  if (!http.begin(client, url)) return false;
  http.addHeader("Content-Type", "application/x-www-form-urlencoded");
  int code = http.POST(String("grant_type=refresh_token&refresh_token=") + refreshToken);
  String res = http.getString();
  http.end();
  if (code != 200) return signIn();
  idToken = jsonValue(res, "id_token");
  refreshToken = jsonValue(res, "refresh_token");
  tokenExpiresAt = millis() + (unsigned long)(jsonValue(res, "expires_in").toInt() - 300) * 1000UL;
  return idToken.length() > 0;
}

bool ensureToken() {
  if (idToken.length() == 0) return signIn();
  if ((long)(millis() - tokenExpiresAt) >= 0) return refreshIdToken();
  return true;
}

int sendJson(const char* method, const String& path, const String& json) {
  if (!ensureToken()) return -1;
  WiFiClientSecure client; makeClient(client);
  HTTPClient http;
  String url = String(DATABASE_URL) + "/" + path + ".json?auth=" + idToken;
  if (!http.begin(client, url)) return -1;
  http.addHeader("Content-Type", "application/json");
  int code = http.sendRequest(method, json);
  if (code == 401) { idToken = ""; }
  http.end();
  return code;
}

String basePath() {
  return String("timingEvents/") + VENUE_ID + "/" + DEVICE_ID;
}

void sendEvent(const PassEvent& ev) {
  String json = String("{\"lane\":") + ev.lane + ",\"ms\":" + ev.ms + ",\"seq\":" + (seqNo++) + ",\"at\":{\".sv\":\"timestamp\"}}";
  for (int attempt = 0; attempt < 3; attempt++) {
    int code = sendJson("POST", basePath() + "/events", json);
    if (code == 200) { Serial.printf("전송 레인 %d  %lu ms\n", ev.lane, (unsigned long)ev.ms); return; }
    Serial.printf("전송 실패 %d, 다시 시도\n", code);
    delay(300);
  }
}

void sendStatus() {
  String json = String("{\"at\":{\".sv\":\"timestamp\"},\"lanes\":") + LANE_COUNT + ",\"rssi\":" + WiFi.RSSI() + ",\"uptime\":" + (millis() / 1000) + "}";
  sendJson("PUT", basePath() + "/status", json);
}

void connectWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("와이파이 연결 중");
  unsigned long started = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - started < 20000) { delay(300); Serial.print("."); }
  Serial.println(WiFi.status() == WL_CONNECTED ? " 연결됨" : " 실패");
}

void setup() {
  Serial.begin(115200);
  pinMode(STATUS_LED, OUTPUT);
  for (int i = 0; i < LANE_COUNT && i < 5; i++) {
    pinMode(LANE_PINS[i], INPUT_PULLUP);
    attachInterruptArg(digitalPinToInterrupt(LANE_PINS[i]), onTrigger, (void*)(uintptr_t)(i + 1), TRIGGER_EDGE);
  }
  if (START_PIN >= 0) {
    pinMode(START_PIN, INPUT_PULLUP);
    attachInterruptArg(digitalPinToInterrupt(START_PIN), onTrigger, (void*)(uintptr_t)0, FALLING);
  }
  connectWifi();
  ensureToken();
  sendStatus();
}

void loop() {
  connectWifi();
  PassEvent ev;
  while (popEvent(ev)) {
    digitalWrite(STATUS_LED, HIGH);
    sendEvent(ev);
    digitalWrite(STATUS_LED, LOW);
  }
  if (millis() - lastStatusAt > 10000) {
    lastStatusAt = millis();
    sendStatus();
  }
  delay(2);
}
