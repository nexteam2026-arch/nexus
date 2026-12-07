#include <esp_random.h>
#include <WiFi.h>
#include <Preferences.h>
#include <WebServer.h>
#include <ArduinoJson.h>
#include <esp_now.h>
#include <esp_wifi.h>
#include <HTTPClient.h>
#include <SPI.h>
#include <SD.h>
#include <MFRC522.h>
#include <ESP_I2S.h>
#include <FastLED.h>
#include <atomic>

#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <freertos/queue.h>
#include <freertos/stream_buffer.h>

// ========================================
// WIFI AND BACKEND
// ========================================

const char* WIFI_SSID = "Home_CSY_2G";
const char* WIFI_PASSWORD = "dilipnaik@200";

String BASE_URL = "http://192.168.1.12:5000";
const char* DEVICE_KEY = "1be7823e4ac4babdce1c448afcca719e25dd1ee7c76243c0f8cd135f75e448d7";

const char* SETUP_PASSWORD = "Nexus@0224";
Preferences netPrefs;
WebServer setupServer(80);
std::atomic<bool> networkHold(true);
bool portalActive = false;
String savedSSID, savedPassword;
unsigned long connectionStarted = 0;

// ========================================
// RFID - VSPI
// ========================================

#define RFID_CS    13
#define RFID_RST   27
#define RFID_SCK   18
#define RFID_MISO  19
#define RFID_MOSI  23

MFRC522 rfid(RFID_CS, RFID_RST);

// ========================================
// TF CARD - HSPI
// ========================================

#define SD_CS      5
#define SD_SCK     14
#define SD_MISO    32
#define SD_MOSI    33
#define SD_SPEED   1000000

SPIClass sdSPI(HSPI);

// ========================================
// MAX98357A
// ========================================

#define I2S_BCLK   26
#define I2S_LRC    25
#define I2S_DIN    22

I2SClass I2S;

// ========================================
// SENSORS
// ========================================

#define MQ2_PIN    34
#define FLAME_PIN  35

#define GAS_THRESHOLD  3000
#define GAS_RESET      2700
#define GAS_WARMUP     60000

#define SENSOR_INTERVAL     100
#define TELEMETRY_INTERVAL  1000

// ========================================
// WS2812B
// ========================================

#define LED_PIN        16
#define NUM_LEDS       60
#define LED_TYPE       WS2812B
#define COLOR_ORDER    GRB
#define BRIGHTNESS     5

CRGB leds[NUM_LEDS];

// ========================================
// AUDIO FILES
// ========================================

const char* AUDIO_START =
  "/new-2/Start.wav";

const char* AUDIO_SHUTDOWN =
  "/new-2/Shutt-Down.wav";

const char* AUDIO_GRANTED =
  "/new-2/Access-Granted.wav";

const char* AUDIO_DENIED =
  "/new-2/Access-Denied.wav";

const char* AUDIO_HAZARD =
  "/new-2/Hazards.wav";

const char* AUDIO_GAS =
  "/new-2/Gas.wav";

const char* AUDIO_FIRE =
  "/new-2/fire.wav";

const char* AUDIO_BATTERY =
  "/new-2/battery.wav";

// ========================================
// AUDIO BUFFER SETTINGS
// ========================================

#define BUFFER_SIZE     32768
#define PREBUFFER_SIZE  24576
#define READ_SIZE       4096
#define PLAY_SAMPLES    512
#define VOLUME          1.00f

StreamBufferHandle_t audioBuffer;

File audioFile;

uint8_t sdBuffer[READ_SIZE];

int16_t monoBuffer[PLAY_SAMPLES];
int16_t stereoBuffer[PLAY_SAMPLES * 2];

uint32_t dataSize = 0;

bool sdReady = false;
bool i2sReady = false;

std::atomic<bool> readerFinished(false);
std::atomic<bool> stopReader(false);
std::atomic<bool> readError(false);

std::atomic<int> currentPriority(0);

std::atomic<int> activeHazardPriority(0);
std::atomic<int> pendingHazardAudio(0);

// ========================================
// SYSTEM STATES
// ========================================

std::atomic<bool> fireAlert(false);
std::atomic<bool> gasAlert(false);

std::atomic<int> rfidLED(0);
std::atomic<uint32_t> rfidLEDTime(0);

bool gasReady = false;
int gasValue = 0;

unsigned long bootTime = 0;
unsigned long lastSensor = 0;
unsigned long lastTelemetry = 0;
unsigned long lastRFID = 0;

bool cardPresent = false;
unsigned long lastCardSeen = 0;

bool previousFlameRaw = false;
unsigned long flameChangedAt = 0;

bool gasHighTiming = false;
bool gasLowTiming = false;

unsigned long gasHighSince = 0;
unsigned long gasLowSince = 0;

// ========================================
// QUEUES
// ========================================

struct AudioRequest {
  char path[64];
  int priority;
};

enum EventType {
  RFID_EVENT,
  GAS_EVENT,
  FIRE_EVENT,
  MULTIPLE_EVENT
};

struct NetworkEvent {
  EventType type;
  char uid[24];
  char eventId[40];
};

struct SensorData {
  int gas;
  bool flame;
  bool gasAlert;
  bool gasReady;
};

QueueHandle_t audioQueue;
QueueHandle_t networkQueue;
QueueHandle_t sensorQueue;

// ========================================
// REQUEST AUDIO
// ========================================

void requestAudio(const char* path, int priority) {

  if (!sdReady || !i2sReady) return;

  AudioRequest request = {};

  snprintf(
    request.path,
    sizeof(request.path),
    "%s",
    path
  );

  request.priority = priority;

  if (xQueueSend(audioQueue, &request, 0) != pdPASS) {
    Serial.println("Audio queue full!");
  }
}

bool shouldInterrupt(int priority) {
  int active = activeHazardPriority.load();

  // Interrupt only when a higher-priority
  // hazard is detected.
  return active > priority;
}

// ========================================
// WAV HEADER READER
// ========================================

uint16_t read16(File &file) {

  uint16_t value = file.read();

  value |= (uint16_t)file.read() << 8;

  return value;
}

uint32_t read32(File &file) {

  uint32_t value = 0;

  for (int i = 0; i < 4; i++) {
    value |= (uint32_t)file.read() << (8 * i);
  }

  return value;
}

bool readWavHeader(File &file) {

  char header[4];

  if (file.read((uint8_t*)header, 4) != 4 ||
      memcmp(header, "RIFF", 4) != 0) {
    return false;
  }

  read32(file);

  if (file.read((uint8_t*)header, 4) != 4 ||
      memcmp(header, "WAVE", 4) != 0) {
    return false;
  }

  bool formatValid = false;

  while (file.available()) {

    char chunkID[4];

    if (file.read((uint8_t*)chunkID, 4) != 4) {
      return false;
    }

    uint32_t chunkSize = read32(file);
    uint32_t chunkStart = file.position();

    if (chunkSize > file.size() - chunkStart) {
      return false;
    }

    if (memcmp(chunkID, "fmt ", 4) == 0) {

      if (chunkSize < 16) return false;

      uint16_t format = read16(file);
      uint16_t channels = read16(file);
      uint32_t sampleRate = read32(file);

      read32(file);
      read16(file);

      uint16_t bits = read16(file);

      formatValid =
        format == 1 &&
        channels == 1 &&
        sampleRate == 16000 &&
        bits == 16;

    } else if (memcmp(chunkID, "data", 4) == 0) {

      dataSize = chunkSize;

      return formatValid &&
             dataSize > 0 &&
             dataSize % 2 == 0;
    }

    if (!file.seek(
          chunkStart + chunkSize +
          (chunkSize % 2))) {
      return false;
    }
  }

  return false;
}

// ========================================
// CORE 0 - SD READER
// ========================================

void sdReaderTask(void* parameter) {

  uint32_t remaining = dataSize;

  while (remaining > 0 && !stopReader.load()) {

    size_t toRead = min(
      remaining,
      (uint32_t)READ_SIZE
    );

    int bytesRead = audioFile.read(
      sdBuffer,
      toRead
    );

    if (bytesRead <= 0 || bytesRead % 2 != 0) {
      readError.store(true);
      break;
    }

    size_t sent = 0;

    while (sent < (size_t)bytesRead &&
           !stopReader.load()) {

      sent += xStreamBufferSend(
        audioBuffer,
        sdBuffer + sent,
        bytesRead - sent,
        pdMS_TO_TICKS(50)
      );
    }

    remaining -= bytesRead;

    vTaskDelay(1);
  }

  audioFile.close();

  readerFinished.store(true);

  vTaskDelete(NULL);
}

// ========================================
// BUFFERED AUDIO PLAYBACK
// ========================================

void playAudio(const AudioRequest &request) {

  if (shouldInterrupt(request.priority)) return;

  readerFinished.store(false);
  stopReader.store(false);
  readError.store(false);

  currentPriority.store(request.priority);

  xStreamBufferReset(audioBuffer);

  audioFile = SD.open(request.path);

  if (!audioFile) {

    Serial.print("Audio missing: ");
    Serial.println(request.path);

    currentPriority.store(0);
    return;
  }

  if (!readWavHeader(audioFile)) {

    Serial.println("Invalid WAV format!");

    audioFile.close();
    currentPriority.store(0);

    return;
  }

  BaseType_t result = xTaskCreatePinnedToCore(
    sdReaderTask,
    "SD Reader",
    4096,
    NULL,
    2,
    NULL,
    0
  );

  if (result != pdPASS) {

    audioFile.close();
    currentPriority.store(0);

    Serial.println("SD reader creation failed!");

    return;
  }

  Serial.print("Prebuffering: ");
  Serial.println(request.path);

  unsigned long preloadStart = millis();

  while (
    xStreamBufferBytesAvailable(audioBuffer)
      < PREBUFFER_SIZE &&
    !readerFinished.load()
  ) {

    if (shouldInterrupt(request.priority) ||
        millis() - preloadStart > 10000) {

      stopReader.store(true);
      break;
    }

    vTaskDelay(1);
  }

  uint32_t played = 0;
  uint32_t emptyChecks = 0;

  unsigned long lastData = millis();

  Serial.print("Playing: ");
  Serial.println(request.path);

  while (played < dataSize && !stopReader.load()) {

    if (shouldInterrupt(request.priority)) {

      stopReader.store(true);
      break;
    }

    size_t wanted = min(
      dataSize - played,
      (uint32_t)sizeof(monoBuffer)
    );

    size_t received = 0;

    while (received < wanted &&
           !stopReader.load()) {

      if (shouldInterrupt(request.priority)) {

        stopReader.store(true);
        break;
      }

      size_t count = xStreamBufferReceive(
        audioBuffer,
        ((uint8_t*)monoBuffer) + received,
        wanted - received,
        pdMS_TO_TICKS(20)
      );

      if (count > 0) {

        received += count;
        lastData = millis();

      } else {

        emptyChecks++;

        if (readerFinished.load() ||
            millis() - lastData > 5000) {
          break;
        }
      }
    }

    if (stopReader.load() ||
        received == 0 ||
        received % 2 != 0) {
      break;
    }

    int samples = received / 2;

    for (int i = 0; i < samples; i++) {

      int16_t sample = (int16_t)(
        monoBuffer[i] * VOLUME
      );

      stereoBuffer[i * 2] = sample;
      stereoBuffer[i * 2 + 1] = sample;
    }

    size_t expected = samples * 4;

    size_t written = I2S.write(
      (uint8_t*)stereoBuffer,
      expected
    );

    if (written != expected) {
      Serial.println("I2S write error!");
      break;
    }

    played += received;

    vTaskDelay(1);
  }

  bool interrupted =
    shouldInterrupt(request.priority);

  stopReader.store(true);

  while (!readerFinished.load()) {
    vTaskDelay(1);
  }

  // Flush audio with silence

  memset(stereoBuffer, 0, sizeof(stereoBuffer));

  for (int i = 0; i < 4; i++) {

    I2S.write(
      (uint8_t*)stereoBuffer,
      sizeof(stereoBuffer)
    );
  }

  Serial.printf(
    "Audio bytes: %lu / %lu\n",
    played,
    dataSize
  );

  Serial.printf(
    "Buffer empty checks: %lu\n",
    emptyChecks
  );

  if (interrupted) {

    Serial.println("Audio interrupted by hazard!");


  } else if (played == dataSize &&
             !readError.load()) {

    Serial.println("Playback completed!");

  } else {

    Serial.println("Playback incomplete!");
  }

  currentPriority.store(0);
}

// ========================================
// CORE 1 - AUDIO TASK
// ========================================

void audioTask(void* parameter) {

  AudioRequest request;

  while (true) {

    int priority = pendingHazardAudio.exchange(0);
    if (priority >= 4 && priority == activeHazardPriority.load()) {
      const char* path = priority == 6 ? AUDIO_HAZARD :
                         priority == 5 ? AUDIO_FIRE : AUDIO_GAS;
      snprintf(request.path, sizeof(request.path), "%s", path);
      request.priority = priority;
      if (sdReady && i2sReady) playAudio(request);
      continue;
    }

    if (xQueueReceive(
          audioQueue,
          &request,
          pdMS_TO_TICKS(20)) == pdPASS) {

      if (!fireAlert.load() &&
          !gasAlert.load()) {

        playAudio(request);
      }
    }

    vTaskDelay(1);
  }
}

// ========================================
// HTTP COMMUNICATION
// ========================================

int postJSON(
  const char* endpoint,
  const String &json,
  String &response
) {

  response = "";

  if (WiFi.status() != WL_CONNECTED) {
    return -1;
  }

  HTTPClient http;

  String url = String(BASE_URL) + endpoint;

  http.setConnectTimeout(1500);
  http.setTimeout(2000);

  if (!http.begin(url)) {
    return -1;
  }

  http.addHeader(
    "Content-Type",
    "application/json"
  );

  http.addHeader(
    "x-device-key",
    DEVICE_KEY
  );

  int code = http.POST(json);

  if (code > 0) {
    response = http.getString();
  }

  Serial.printf(
    "%s HTTP: %d\n",
    endpoint,
    code
  );

  http.end();

  return code;
}

// ========================================
// RFID BACKEND RESPONSE
// ========================================

void sendRFID(const char* uid) {

  String json =
    "{\"uid\":\"" + String(uid) + "\"}";

  String response;

  int code = postJSON(
    "/api/rfid/scan",
    json,
    response
  );

  Serial.println(response);

  if (code == 201) {

    Serial.println("Access granted!");

    rfidLEDTime.store(millis());
    rfidLED.store(1);

    requestAudio(AUDIO_GRANTED, 2);

  } else if (code == 404 || code == 403) {

    Serial.println("Access denied!");

    rfidLEDTime.store(millis());
    rfidLED.store(2);

    requestAudio(AUDIO_DENIED, 2);

  } else if (code == 200) {

    Serial.println("Duplicate scan ignored.");

  } else {

    Serial.println("RFID communication failed.");

    rfidLEDTime.store(millis());
    rfidLED.store(3);
  }
}

// ========================================
// SEND HAZARD TO WEBSITE
// ========================================

bool sendHazard(const NetworkEvent &event) {
  String message = event.type == MULTIPLE_EVENT
    ? "Multiple hazards detected: Fire and Gas"
    : event.type == FIRE_EVENT ? "Fire detected by NEXUS"
    : "Gas detected by NEXUS";

  String json =
    "{\"level\":\"critical\",\"message\":\"" +
    message + "\",\"eventId\":\"" + String(event.eventId) + "\"}";

  String response;

  int code = postJSON(
    "/api/hazards",
    json,
    response
  );

  return code >= 200 && code < 300;
}

// ========================================
// SEND LIVE SENSOR DATA
// ========================================

void sendSensorData(const SensorData &data) {

  String json = "{";

  json += "\"gas\":" + String(data.gas);

  json += ",\"flame\":";
  json += data.flame ? "true" : "false";

  json += ",\"gasAlert\":";
  json += data.gasAlert ? "true" : "false";

  json += ",\"gasReady\":";
  json += data.gasReady ? "true" : "false";

  json += "}";

  String response;

  postJSON(
    "/api/sensors",
    json,
    response
  );
}

// Network configuration runs only in the network task.
String htmlEscape(String v) {
  v.replace("&", "&amp;"); v.replace("<", "&lt;");
  v.replace(">", "&gt;"); v.replace("\"", "&quot;");
  v.replace("'", "&#39;"); return v;
}
void holdRover() {
  networkHold.store(true);
  // Allow the existing rover heartbeat timeout to expire before scanning.
  vTaskDelay(pdMS_TO_TICKS(1500));
}
void startSetupPortal() {
  holdRover();
  WiFi.disconnect(false, false);
  WiFi.mode(WIFI_AP_STA);
  if (!WiFi.softAP("NEXUS_SETUP", SETUP_PASSWORD)) {
    Serial.println("Setup AP failed"); return;
  }
  setupServer.on("/", HTTP_GET, []() {
    if (setupServer.client().localIP() != WiFi.softAPIP()) { setupServer.send(403,"text/plain","Setup AP only"); return; }
    String page = "<!doctype html><meta name='viewport' content='width=device-width,initial-scale=1'><h1>NEXUS Network Setup</h1><p>Robot motion inhibited during setup.</p><form method='post' action='/save'><label>Wi-Fi network <select name='ssid' required>";
    int n = WiFi.scanNetworks();
    for (int i=0; i<n && i<40; i++) {
      String ssid = htmlEscape(WiFi.SSID(i));
      if (ssid.length()) page += "<option value='"+ssid+"'>"+ssid+" ("+String(WiFi.RSSI(i))+" dBm)</option>";
    }
    WiFi.scanDelete();
    page += "</select></label><p><label>Password <input name='password' type='password' maxlength='63'></label></p><p><label>Backend URL <input name='backend' required value='"+htmlEscape(BASE_URL)+"'></label></p><button>Save and connect</button></form>";
    setupServer.sendHeader("Cache-Control", "no-store");
    setupServer.send(200,"text/html",page);
  });
  setupServer.on("/save", HTTP_POST, []() {
    if (setupServer.client().localIP() != WiFi.softAPIP()) { setupServer.send(403,"text/plain","Setup AP only"); return; }
    String ssid=setupServer.arg("ssid"), pass=setupServer.arg("password"), url=setupServer.arg("backend");
    if (!ssid.length() || ssid.length()>32 || (pass.length() && pass.length()<8) || pass.length()>63 || !url.startsWith("http://") || url.length()>150) {
      setupServer.send(400,"text/plain","Invalid settings"); return;
    }
    // Keep the AP available while testing the candidate credentials.
    WiFi.begin(ssid.c_str(),pass.c_str());
    unsigned long started=millis();
    while (WiFi.status()!=WL_CONNECTED && millis()-started<15000) vTaskDelay(pdMS_TO_TICKS(100));
    if (WiFi.status()!=WL_CONNECTED) {
      WiFi.disconnect(false,false);
      setupServer.send(400,"text/plain","Connection failed. Return to setup and retry."); return;
    }
    netPrefs.putString("ssid",ssid); netPrefs.putString("pass",pass); netPrefs.putString("backend",url);
    savedSSID=ssid; savedPassword=pass; BASE_URL=url;
    setupServer.send(200,"text/plain","Connected. Join the selected Wi-Fi on your phone or laptop. Restarting NEXUS.");
    vTaskDelay(pdMS_TO_TICKS(1000)); ESP.restart();
  });
  setupServer.begin(); portalActive=true;
  Serial.println("NEXUS_SETUP: http://192.168.4.1");
}
void serviceNetworkSettings() {
  static unsigned long lastStatus=0, lastPoll=0;
  if (portalActive) { setupServer.handleClient(); return; }
  if (WiFi.status()!=WL_CONNECTED) {
    networkHold.store(true);
    if (millis()-connectionStarted>=20000) startSetupPortal();
    return;
  }
  connectionStarted=millis();
  networkHold.store(false);
  if (millis()-lastStatus>=2500) {
    lastStatus=millis();
    JsonDocument doc;
    doc["connected"]=true; doc["ssid"]=WiFi.SSID(); doc["ip"]=WiFi.localIP().toString();
    doc["rssi"]=WiFi.RSSI(); doc["channel"]=WiFi.channel();
    doc["espNowConnected"]=nullptr; doc["safeToSwitch"]=false;
    String body,response; serializeJson(doc,body);
    postJSON("/api/network/device/status",body,response);
  }
  if (millis()-lastPoll<700) return;
  lastPoll=millis();
  HTTPClient http;
  http.setConnectTimeout(1000); http.setTimeout(1500);
  if (!http.begin(BASE_URL+"/api/network/device/command")) return;
  http.addHeader("x-device-key",DEVICE_KEY);
  int code=http.GET(); String response=code==200?http.getString():String(); http.end();
  if (code!=200) return;
  JsonDocument command;
  if (deserializeJson(command,response) || command["command"].isNull()) return;
  String id=command["command"]["id"].as<String>();
  String type=command["command"]["type"].as<String>();
  JsonDocument result; result["id"]=id; result["success"]=false;
  if (type=="scan") {
    holdRover();
    int n=WiFi.scanNetworks(false,false,false,120);
    result["success"]=n>=0;
    JsonArray list=result["networks"].to<JsonArray>();
    for (int i=0;i<n && i<40;i++) {
      if (!WiFi.SSID(i).length()) continue;
      JsonObject item=list.add<JsonObject>();
      item["ssid"]=WiFi.SSID(i); item["rssi"]=WiFi.RSSI(i);
      item["secured"]=WiFi.encryptionType(i)!=WIFI_AUTH_OPEN;
    }
    WiFi.scanDelete();
  }
  String body,reply; serializeJson(result,body);
  postJSON("/api/network/device/result",body,reply);
  // Dashboard connect deliberately disabled until secure transport is implemented.
}

// ========================================
// CORE 0 - NETWORK TASK
// ========================================

void networkTask(void* parameter) {

  NetworkEvent event;
  SensorData data;

  NetworkEvent pending[32];
  unsigned int head = 0, count = 0;

  unsigned long lastHazardAttempt = 0;

  while (true) {

    serviceNetworkSettings();
    bool connected =
      !portalActive && WiFi.status() == WL_CONNECTED;

    if (xQueueReceive(
          networkQueue,
          &event,
          pdMS_TO_TICKS(20)) == pdPASS) {

      if (event.type != RFID_EVENT) {
        if (count < 32) {
          pending[(head + count) % 32] = event;
          count++;
        } else Serial.println("Hazard retry buffer full!");
      } else {

        if (connected) {

          sendRFID(event.uid);

        } else {

          Serial.println(
            "WiFi offline. Tap RFID again."
          );

          rfidLEDTime.store(millis());
          rfidLED.store(3);
        }
      }
    }

    if (connected) {

      if (millis() - lastHazardAttempt >= 2000) {

        lastHazardAttempt = millis();

        if (count && sendHazard(pending[head])) {
          head = (head + 1) % 32;
          count--;
        }
      }

      if (xQueueReceive(
            sensorQueue,
            &data,
            0) == pdPASS) {

        sendSensorData(data);
      }
    }

    vTaskDelay(pdMS_TO_TICKS(20));
  }
}

// ========================================
// QUEUE HAZARD EVENT
// ========================================

void queueHazard(EventType type) {

  NetworkEvent event = {};

  event.type = type;
  snprintf(event.eventId, sizeof(event.eventId), "%08lx-%08lx-%08lx",
           (unsigned long)esp_random(), (unsigned long)esp_random(),
           (unsigned long)esp_random());

  if (xQueueSend(
        networkQueue,
        &event,
        0) != pdPASS) {

    Serial.println("Network queue full!");
  }
}

// ========================================
// GAS AND FLAME MONITORING
// ========================================

void updateSensors() {

  unsigned long now = millis();

  if (now - lastSensor < SENSOR_INTERVAL) {
    return;
  }

  lastSensor = now;

  // Average 10 gas readings

  uint32_t total = 0;

  for (int i = 0; i < 10; i++) {
    total += analogRead(MQ2_PIN);
  }

  gasValue = total / 10;

  gasReady = now - bootTime >= GAS_WARMUP;

  // --------------------------------------
  // FLAME SENSOR
  // --------------------------------------

  bool flameRaw =
    digitalRead(FLAME_PIN) == LOW;

  if (flameRaw != previousFlameRaw) {

    previousFlameRaw = flameRaw;
    flameChangedAt = now;
  }

  if (flameRaw &&
      !fireAlert.load() &&
      now - flameChangedAt >= 200) {

    fireAlert.store(true);

    Serial.println("FIRE DETECTED!");

    queueHazard(FIRE_EVENT);
  }

  if (!flameRaw &&
      fireAlert.load() &&
      now - flameChangedAt >= 1000) {

    fireAlert.store(false);

    Serial.println("Fire cleared.");
  }

  // --------------------------------------
  // GAS SENSOR
  // --------------------------------------

  if (gasReady) {

    if (!gasAlert.load()) {

      if (gasValue >= GAS_THRESHOLD) {

        if (!gasHighTiming) {

          gasHighTiming = true;
          gasHighSince = now;
        }

        if (now - gasHighSince >= 500) {

          gasAlert.store(true);

          gasHighTiming = false;

          Serial.println("GAS DETECTED!");

          queueHazard(GAS_EVENT);
        }

      } else {

        gasHighTiming = false;
      }

    } else {

      if (gasValue <= GAS_RESET) {

        if (!gasLowTiming) {

          gasLowTiming = true;
          gasLowSince = now;
        }

        if (now - gasLowSince >= 2000) {

          gasAlert.store(false);

          gasLowTiming = false;

          Serial.println("Gas level cleared.");
        }

      } else {

        gasLowTiming = false;
      }
    }
  }

  // Select one warning for the current combined sensor state.
  int priority = fireAlert.load() && gasAlert.load() ? 6 :
                 fireAlert.load() ? 5 : gasAlert.load() ? 4 : 0;
  int previous = activeHazardPriority.exchange(priority);
  if (priority != previous) {
    pendingHazardAudio.store(priority);
    if (priority == 6) {
      Serial.println("MULTIPLE HAZARDS DETECTED!");
      queueHazard(MULTIPLE_EVENT);
    }
  }

  // --------------------------------------
  // LIVE SENSOR UPDATE
  // --------------------------------------

  if (now - lastTelemetry >=
      TELEMETRY_INTERVAL) {

    lastTelemetry = now;

    SensorData data;

    data.gas = gasValue;
    data.flame = fireAlert.load();
    data.gasAlert = gasAlert.load();
    data.gasReady = gasReady;

    xQueueOverwrite(sensorQueue, &data);

    Serial.printf(
      "Gas ADC: %d | Fire: %s | Gas: %s | MQ2: %s\n",
      gasValue,
      fireAlert.load() ? "DETECTED" : "CLEAR",
      gasAlert.load() ? "ALERT" : "NORMAL",
      gasReady ? "READY" : "WARMING UP"
    );
  }
}

// ========================================
// RFID CARD PRESENCE
// ========================================

bool isCardStillPresent() {

  byte buffer[2];
  byte size = sizeof(buffer);

  MFRC522::StatusCode status =
    rfid.PICC_WakeupA(buffer, &size);

  if (status == MFRC522::STATUS_OK ||
      status == MFRC522::STATUS_COLLISION) {

    if (rfid.PICC_ReadCardSerial()) {

      rfid.PICC_HaltA();
      rfid.PCD_StopCrypto1();
    }

    return true;
  }

  return false;
}

// ========================================
// RFID MONITORING
// ========================================

void updateRFID() {

  unsigned long now = millis();

  if (now - lastRFID < 100) return;

  lastRFID = now;

  if (cardPresent) {

    if (isCardStillPresent()) {

      lastCardSeen = now;

    } else if (now - lastCardSeen >= 500) {

      cardPresent = false;

      Serial.println("RFID card removed.");
    }

    return;
  }

  // Wake halted cards too, including after a failed selection.
  byte atqa[2];
  byte atqaSize = sizeof(atqa);
  MFRC522::StatusCode status = rfid.PICC_WakeupA(atqa, &atqaSize);
  if (status != MFRC522::STATUS_OK &&
      status != MFRC522::STATUS_COLLISION) return;

  if (!rfid.PICC_ReadCardSerial()) {
    Serial.println("RFID: card detected, UID selection failed");
    return;
  }

  char uid[24] = {};

  for (byte i = 0; i < rfid.uid.size; i++) {

    snprintf(
      uid + i * 2,
      sizeof(uid) - i * 2,
      "%02X",
      rfid.uid.uidByte[i]
    );
  }

  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();

  cardPresent = true;
  lastCardSeen = now;

  Serial.print("RFID UID: ");
  Serial.println(uid);

  NetworkEvent event = {};

  event.type = RFID_EVENT;

  snprintf(
    event.uid,
    sizeof(event.uid),
    "%s",
    uid
  );

  if (xQueueSend(
        networkQueue,
        &event,
        0) != pdPASS) {

    Serial.println("RFID queue full. Tap again.");
  }
}

// ========================================
// LED STATUS CONTROL
// ========================================

void updateLEDs() {

  static unsigned long lastUpdate = 0;

  unsigned long now = millis();

  if (now - lastUpdate < 50) return;

  lastUpdate = now;

  CRGB color = CRGB::Blue;

  bool blink = (now / 250) % 2 == 0;

  // Combined hazards take precedence.
  if (fireAlert.load() && gasAlert.load()) {
    color = blink ? CRGB::Orange : CRGB::Black;
  } else if (fireAlert.load()) {

    color = blink
      ? CRGB::Red
      : CRGB::Black;

  // GAS

  } else if (gasAlert.load()) {

    color = blink
      ? CRGB::Yellow
      : CRGB::Black;

  // RFID

  } else if (
    rfidLED.load() != 0 &&
    now - rfidLEDTime.load() < 3000
  ) {

    int state = rfidLED.load();

    if (state == 1) {

      color = CRGB::Green;

    } else if (state == 2) {

      color = CRGB::Red;

    } else {

      color = CRGB::Orange;
    }

  // STARTUP

  } else if (currentPriority.load() == 1 ||
             now - bootTime < 3000) {

    fill_solid(
      leds,
      NUM_LEDS,
      CRGB::Black
    );

    int position = (now / 40) % NUM_LEDS;

    for (int i = 0; i < 6; i++) {

      leds[(position + i) % NUM_LEDS] =
        CRGB::White;
    }

    FastLED.show();

    return;

  // NORMAL

  } else {

    color = CRGB::Blue;
  }

  fill_solid(leds, NUM_LEDS, color);

  FastLED.show();
}

// ========================================
// WIFI STATUS
// ========================================

void updateWiFiStatus() {

  static bool wasConnected = false;

  bool connected =
    WiFi.status() == WL_CONNECTED;

  if (connected && !wasConnected) {

    Serial.println("WiFi Connected!");

    Serial.print("ESP32 IP: ");
    Serial.println(WiFi.localIP());
  }

  if (!connected && wasConnected) {

    Serial.println("WiFi disconnected!");
  }

  wasConnected = connected;
}

// ========================================
// SETUP
// ========================================

void setup() {

  Serial.begin(115200);

  delay(1000);

  bootTime = millis();

  Serial.println("========================");
  Serial.println("NEXUS V4.0 NETWORK TEST");
  Serial.println("========================");

  // Initialize chip-select pins

  pinMode(RFID_CS, OUTPUT);
  digitalWrite(RFID_CS, HIGH);

  pinMode(SD_CS, OUTPUT);
  digitalWrite(SD_CS, HIGH);

  // RFID - VSPI

  SPI.begin(
    RFID_SCK,
    RFID_MISO,
    RFID_MOSI,
    RFID_CS
  );

  rfid.PCD_Init();

  delay(100);

  Serial.println("RFID STATUS:");

  rfid.PCD_DumpVersionToSerial();

  // SD card - HSPI

  sdSPI.begin(
    SD_SCK,
    SD_MISO,
    SD_MOSI,
    SD_CS
  );

  sdReady = SD.begin(
    SD_CS,
    sdSPI,
    SD_SPEED
  );

  if (sdReady) {

    Serial.println("SD Card Mounted!");

    Serial.printf(
      "Card size: %llu MB\n",
      SD.cardSize() / (1024ULL * 1024ULL)
    );

  } else {

    Serial.println("SD Card Mount Failed!");
  }

  // MAX98357A

  I2S.setPins(
    I2S_BCLK,
    I2S_LRC,
    I2S_DIN
  );

  i2sReady = I2S.begin(
    I2S_MODE_STD,
    16000,
    I2S_DATA_BIT_WIDTH_16BIT,
    I2S_SLOT_MODE_STEREO
  );

  if (i2sReady) {

    Serial.println("MAX98357A Initialized!");

  } else {

    Serial.println("I2S Initialization Failed!");
  }

  // MQ2 and Flame

  pinMode(MQ2_PIN, INPUT);
  pinMode(FLAME_PIN, INPUT);

  analogReadResolution(12);

  analogSetPinAttenuation(
    MQ2_PIN,
    ADC_11db
  );

  Serial.println("MQ2 Initialized!");
  Serial.println("Flame Sensor Initialized!");

  // LED strip

  FastLED.addLeds<
    LED_TYPE,
    LED_PIN,
    COLOR_ORDER
  >(leds, NUM_LEDS);

  FastLED.setBrightness(BRIGHTNESS);

  fill_solid(
    leds,
    NUM_LEDS,
    CRGB::Black
  );

  FastLED.show();

  Serial.println("60 LEDs Initialized!");

  // Queues and audio buffer

  audioQueue = xQueueCreate(
    8,
    sizeof(AudioRequest)
  );

  networkQueue = xQueueCreate(
    16,
    sizeof(NetworkEvent)
  );

  sensorQueue = xQueueCreate(
    1,
    sizeof(SensorData)
  );

  audioBuffer = xStreamBufferCreate(
    BUFFER_SIZE,
    1
  );

  if (!audioQueue ||
      !networkQueue ||
      !sensorQueue ||
      !audioBuffer) {

    Serial.println("Memory allocation failed!");

    while (true) delay(1000);
  }

  Serial.println("32KB Audio Buffer Ready!");

  // WiFi

  WiFi.mode(WIFI_STA);

  WiFi.persistent(false);
  WiFi.setAutoReconnect(true);
  netPrefs.begin("nexus-net", false);
  savedSSID = netPrefs.getString("ssid", WIFI_SSID);
  savedPassword = netPrefs.getString("pass", WIFI_PASSWORD);
  BASE_URL = netPrefs.getString("backend", BASE_URL);
  connectionStarted = millis();
  WiFi.begin(savedSSID.c_str(), savedPassword.c_str());

  Serial.println("Connecting to WiFi...");

  // Background tasks

  BaseType_t audioResult =
    xTaskCreatePinnedToCore(
      audioTask,
      "Audio Task",
      6144,
      NULL,
      2,
      NULL,
      1
    );

  BaseType_t networkResult =
    xTaskCreatePinnedToCore(
      networkTask,
      "Network Task",
      8192,
      NULL,
      1,
      NULL,
      0
    );

  if (audioResult != pdPASS ||
      networkResult != pdPASS) {

    Serial.println("Task creation failed!");

    while (true) delay(1000);
  }

  // Reinitialize after all peripheral setup, before scanning starts.
  rfid.PCD_Init();
  delay(50);
  Serial.println("RFID final startup check:");
  rfid.PCD_DumpVersionToSerial();

  // Startup announcement

  requestAudio(AUDIO_START, 1);

  Serial.println("========================");
  Serial.println("NEXUS SYSTEM READY");
  Serial.println("========================");

  Serial.println("MQ2 warming up...");
  Serial.println("Flame monitoring active.");
  Serial.println("RFID monitoring active.");
}

// ========================================
// MAIN LOOP
// ========================================

// Local diagnostics: no synthetic hazard or attendance API calls.
void updateDiagnostics() {
  static unsigned long lastCheck = 0;
  if (millis() - lastCheck >= 10000) {
    lastCheck = millis();
    byte version = rfid.PCD_ReadRegister(MFRC522::VersionReg);
    Serial.printf("RFID register: 0x%02X | card latched: %s\n",
                  version, cardPresent ? "YES" : "NO");
  }
  while (Serial.available()) {
    char command = Serial.read();
    if (command == 'g' || command == 'G') {
      if (fireAlert.load() || gasAlert.load()) {
        Serial.println("Audio test skipped: active hazard");
      } else {
        Serial.println("Local gas WAV test (no hazard API event)");
        requestAudio(AUDIO_GAS, 2);
      }
    } else if (command == 'r' || command == 'R') {
      Serial.println("Remove all cards before RFID reset.");
      rfid.PCD_Init();
      cardPresent = false;
      rfid.PCD_DumpVersionToSerial();
    }
  }
}

// ESP-NOW patrol heartbeat. Channel 0 follows the associated Wi-Fi AP.
struct PatrolPacket { uint32_t magic, sequence; uint8_t ready, fire, gas, reserved; };
static_assert(sizeof(PatrolPacket)==12, "Packet layout");
const uint8_t roverMAC[] = {0x68,0x25,0xDD,0xFD,0x1F,0x1C};
void updatePatrolLink() {
  static bool initialized=false;
  static uint32_t last=0, seq=0;
  if (millis()-last < 200) return;
  last=millis();
  // Stop on router loss rather than transmit on an unknown channel.
  if (networkHold.load() || WiFi.status()!=WL_CONNECTED) return;
  if (!initialized) {
    if (esp_now_init()!=ESP_OK) return;
    esp_now_peer_info_t peer={};
    memcpy(peer.peer_addr,roverMAC,6);
    peer.channel=0; peer.ifidx=WIFI_IF_STA; peer.encrypt=false;
    if (esp_now_add_peer(&peer)!=ESP_OK) { esp_now_deinit(); return; }
    initialized=true;
    Serial.printf("ESP-NOW ready, WiFi channel %d\n", WiFi.channel());
  }
  PatrolPacket packet={0x4E455855,++seq,
    uint8_t(gasReady && millis()-bootTime>=5000),
    uint8_t(fireAlert.load()),uint8_t(gasAlert.load()),0};
  esp_now_send(roverMAC,reinterpret_cast<const uint8_t*>(&packet),sizeof(packet));
}
void loop() {

  updateSensors();
  updatePatrolLink();

  updateRFID();

  updateDiagnostics();

  updateLEDs();

  updateWiFiStatus();

  delay(1);
}