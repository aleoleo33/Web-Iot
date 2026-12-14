// =========================================================
// 1. KONFIGURASI BLYNK DEVICE INFO
// =========================================================
#define BLYNK_TEMPLATE_ID   "TMPL6OcSyxbF4"
#define BLYNK_TEMPLATE_NAME "Smart Security IoT"
#define BLYNK_AUTH_TOKEN    "5I8Pqp6E4px6cIeMN68HdAz0BEBOWRrN"

#define BLYNK_PRINT Serial
#include <SPI.h>
#include <MFRC522.h>
#include <WiFi.h>
#include <BlynkSimpleEsp32.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>

// =========================================================
// 2. KONFIGURASI WIFI & SUPABASE
// =========================================================
const char* ssid     = "syum";
const char* password = "hisyammm";

const String SUPABASE_URL = "https://dhkifgdoisbjkhlxcuip.supabase.co"; 
// GANTI DENGAN ANON PUBLIC KEY SUPABASE YANG DIAWALI "eyJ..."
const String SUPABASE_KEY = "sb_publishable_TCl1cceq-vOXGxCCJbzAng_fQimJWWN"; 

// =========================================================
// 3. KONFIGURASI PIN HARDWARE ESP32
// =========================================================
#define SS_PIN       5    // Pin SDA (SS) NFC
#define RST_PIN      22   // Pin RST NFC
#define PIR_PIN      27   // Pin OUT Sensor PIR
#define SIM_BTN_PIN  0    // Tombol fisik BOOT bawaan ESP32 (GPIO 0) untuk simulasi NFC

MFRC522 rfid(SS_PIN, RST_PIN);
WidgetTerminal terminal(V5);

// =========================================================
// 4. UID KARTU, STATUS SISTEM & COUNTER
// =========================================================
String myCardUID     = "10AC485C"; // UID Kartu Utama (Valid)
String cadanganUID   = "715277E7"; // UID Kartu Cadangan (Valid)
String fakeDeniedUID = "9F3B120A"; // UID Simulasi Kartu Asing (Ditolak)

bool isArmed      = true;  // true = Waspada (ARMED), false = Aman (DISARMED)
bool nfcAvailable = false; // Otomatis mendeteksi apakah hardware NFC aktif
int motionCount   = 0;
bool lastPirState = LOW;

// --- VARIABEL MILLIS (NON-BLOCKING) ---
unsigned long previousMillisPIR = 0;
const long intervalPIR = 4000;

unsigned long previousMillisNFC = 0;
const long intervalNFC = 1500;

// Variabel pembacaan tombol BOOT (Tekan singkat = Valid, Tekan tahan = Ditolak)
unsigned long btnPressStart = 0;
bool btnWasPressed = false;

// =========================================================
// FUNGSI HELPER: KIRIM PESAN KE TERMINAL BLYNK (V5)
// =========================================================
void logToTerminal(String msg) {
  if (Blynk.connected()) {
    terminal.println(msg);
    terminal.flush();
  }
}

// =========================================================
// FUNGSI MENGIRIM LOG KE SUPABASE
// =========================================================
void sendToSupabase(String eventType, String cardUID, String systemState) {
  if (WiFi.status() == WL_CONNECTED) {
    WiFiClientSecure client;
    client.setInsecure(); 
    
    HTTPClient http;
    String url = SUPABASE_URL + "/rest/v1/iot_logs";
    http.setTimeout(5000);
    
    http.begin(client, url);
    http.addHeader("apikey", SUPABASE_KEY);
    http.addHeader("Authorization", "Bearer " + SUPABASE_KEY);
    http.addHeader("Content-Type", "application/json");
    http.addHeader("Prefer", "return=minimal");

    String payload = "{\"event_type\":\"" + eventType + "\", \"uid\":\"" + cardUID + "\", \"system_state\":\"" + systemState + "\"}";

    int httpResponseCode = http.POST(payload);
    if (httpResponseCode == 201) {
      Serial.println("✅ Supabase: Data tersimpan! (" + eventType + ")");
    } else {
      Serial.print("⚠️ Supabase Error Code: ");
      Serial.println(httpResponseCode);
    }
    http.end();
  }
}

// =========================================================
// FUNGSI TERPUSAT PEMROSESAN KARTU NFC (FISIK MAUPUN SIMULASI)
// =========================================================
void processNFCEvent(String tagUID) {
  tagUID.replace(":", "");
  tagUID.replace(" ", "");
  tagUID.toUpperCase();

  Serial.print("💳 Kartu Diproses: ");
  Serial.println(tagUID);

  String cleanPrimary = myCardUID;
  cleanPrimary.replace(":", "");
  cleanPrimary.toUpperCase();

  String cleanBackup = cadanganUID;
  cleanBackup.replace(":", "");
  cleanBackup.toUpperCase();

  if (tagUID == cleanPrimary || tagUID == cleanBackup) {
    isArmed = !isArmed;
    
    if (isArmed) {
      Serial.println("SISTEM DIAKTIFKAN (MODE WASPADA) 🔴");
      if (Blynk.connected()) {
        Blynk.virtualWrite(V0, 1);
        Blynk.virtualWrite(V2, "ARMED via NFC (" + tagUID + ")");
        logToTerminal("[NFC] Valid (" + tagUID + ") -> ARMED");
      }
      sendToSupabase("MODE_CHANGED", tagUID, "ARMED");
    } else {
      Serial.println("SISTEM DIMATIKAN (MODE AMAN) 🟢");
      if (Blynk.connected()) {
        Blynk.virtualWrite(V0, 0);
        Blynk.virtualWrite(V1, 0);
        Blynk.virtualWrite(V4, 0);
        Blynk.virtualWrite(V2, "DISARMED via NFC (" + tagUID + ")");
        logToTerminal("[NFC] Valid (" + tagUID + ") -> DISARMED");
      }
      sendToSupabase("MODE_CHANGED", tagUID, "DISARMED");
    }
  } else {
    Serial.println("❌ AKSES DITOLAK: Kartu tidak dikenali!");
    if (Blynk.connected()) {
      Blynk.virtualWrite(V2, "DITOLAK: " + tagUID);
      logToTerminal("[DENIED] Kartu asing: " + tagUID);
      Blynk.logEvent("access_denied", "Kartu tidak dikenal ditolak: " + tagUID);
    }
    sendToSupabase("ACCESS_DENIED", tagUID, isArmed ? "ARMED" : "DISARMED");
  }
}

// =========================================================
// KONTROL DARI WIDGET SWITCH BLYNK -> VIRTUAL PIN V0
// =========================================================
BLYNK_WRITE(V0) {
  int pinValue = param.asInt();
  isArmed = (pinValue == 1);
  
  if (isArmed) {
    Serial.println("📱 [BLYNK V0] Sistem diaktifkan (MODE WASPADA) 🔴");
    Blynk.virtualWrite(V2, "ARMED via Blynk");
    logToTerminal("[APP] Mode diubah -> ARMED");
    sendToSupabase("MODE_CHANGED", "BLYNK_APP", "ARMED");
  } else {
    Serial.println("📱 [BLYNK V0] Sistem dimatikan (MODE AMAN) 🟢");
    Blynk.virtualWrite(V1, 0);
    Blynk.virtualWrite(V4, 0);
    Blynk.virtualWrite(V2, "DISARMED via Blynk");
    logToTerminal("[APP] Mode diubah -> DISARMED");
    sendToSupabase("MODE_CHANGED", "BLYNK_APP", "DISARMED");
  }
}

// =========================================================
// SETUP
// =========================================================
void setup() {
  Serial.begin(115200);
  delay(2000);
  
  Serial.println("\n=== MEMULAI SISTEM KEAMANAN IOT ===");

  pinMode(PIR_PIN, INPUT);
  pinMode(SIM_BTN_PIN, INPUT_PULLUP); // Tombol BOOT ESP32 aktif LOW saat ditekan

  // 1. KONEKSI WIFI
  Serial.print("Menghubungkan ke WiFi: ");
  Serial.println(ssid);
  WiFi.begin(ssid, password);
  
  int percobaan = 0;
  while (WiFi.status() != WL_CONNECTED && percobaan < 20) {
    delay(500);
    Serial.print(".");
    percobaan++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n✅ WiFi Terhubung!");
    Blynk.config(BLYNK_AUTH_TOKEN);
    Blynk.connect(5000);
    if (Blynk.connected()) {
      Serial.println("✅ Blynk Terhubung!");
    }
  }

  // 2. CEK MODUL NFC FISIK (JIKA GAGAL, OTOMATIS SIAP MODE SIMULASI)
  SPI.begin(); 
  rfid.PCD_Init();
  delay(100);
  byte v = rfid.PCD_ReadRegister(rfid.VersionReg);
  if (v != 0x00 && v != 0xFF) {
    nfcAvailable = true;
    Serial.print("✅ Modul NFC Fisik Aktif (v0x");
    Serial.print(v, HEX);
    Serial.println(")");
  } else {
    nfcAvailable = false;
    Serial.println("ℹ️ NFC Fisik Offline -> Gunakan Tombol BOOT ESP32 atau Ketik '1'/'2' di Serial.");
  }

  // 3. SINKRONISASI AWAL BLYNK (V0 - V5)
  if (Blynk.connected()) {
    Blynk.virtualWrite(V0, 1);
    Blynk.virtualWrite(V1, 0);
    Blynk.virtualWrite(V2, "Sistem Siap (ARMED)");
    Blynk.virtualWrite(V3, motionCount);
    Blynk.virtualWrite(V4, 0);
    
    terminal.clear();
    logToTerminal("=== SMART SECURITY IOT ===");
    logToTerminal("[SYS] Sistem aktif (ARMED)");
  }
  
  sendToSupabase("SYSTEM_START", "-", "ARMED");
  Serial.println("=================================");
  Serial.println("PANDUAN SIMULASI NFC:");
  Serial.println("- Tekan singkat tombol BOOT (ESP32) atau ketik '1' -> Kartu Valid (ARMED/DISARMED)");
  Serial.println("- Tekan tahan tombol BOOT (1.2 detik) atau ketik '2' -> Kartu Asing (ACCESS_DENIED)");
  Serial.println("=================================");
}

// =========================================================
// LOOP UTAMA
// =========================================================
void loop() {
  if (Blynk.connected()) {
    Blynk.run();
  }
  
  unsigned long currentMillis = millis();

  // ---------------------------------------------------------
  // 1. LOGIKA SENSOR PIR
  // ---------------------------------------------------------
  if (isArmed) {
    int pirState = digitalRead(PIR_PIN);

    if (pirState == HIGH) {
      if (currentMillis - previousMillisPIR >= intervalPIR) {
        previousMillisPIR = currentMillis; 
        motionCount++;
        
        Serial.println("⚠️ [PIR] BAHAYA: Pergerakan terdeteksi!");
        
        if (Blynk.connected()) {
          Blynk.virtualWrite(V1, 1);
          Blynk.virtualWrite(V2, "BAHAYA! Gerakan Terdeteksi");
          Blynk.virtualWrite(V3, motionCount);
          Blynk.virtualWrite(V4, 1);
          logToTerminal("[PIR] Gerakan terdeteksi (#" + String(motionCount) + ")");
          Blynk.logEvent("intruder_alert", "Peringatan! Gerakan terdeteksi di ruangan.");
        }
        
        sendToSupabase("MOTION_DETECTED", "-", "ARMED");
      }
      lastPirState = HIGH;
    } else if (lastPirState == HIGH) {
      lastPirState = LOW;
      if (Blynk.connected()) {
        Blynk.virtualWrite(V1, 0);
        Blynk.virtualWrite(V4, 0);
      }
    }
  }

  // ---------------------------------------------------------
  // 2A. PEMBACAAN NFC FISIK (JIKA TERDETEKSI)
  // ---------------------------------------------------------
  if (nfcAvailable && (currentMillis - previousMillisNFC >= intervalNFC)) {
    if (rfid.PICC_IsNewCardPresent() && rfid.PICC_ReadCardSerial()) {
      String tagUID = "";
      for (byte i = 0; i < rfid.uid.size; i++) {
        if (rfid.uid.uidByte[i] < 0x10) tagUID += "0";
        tagUID += String(rfid.uid.uidByte[i], HEX);
      }
      processNFCEvent(tagUID);
      previousMillisNFC = currentMillis;
      rfid.PICC_HaltA();
      rfid.PCD_StopCrypto1();
    }
  }

  // ---------------------------------------------------------
  // 2B. SIMULASI NFC VIA TOMBOL FISIK "BOOT" ESP32 (GPIO 0)
  // ---------------------------------------------------------
  int btnState = digitalRead(SIM_BTN_PIN);
  if (btnState == LOW && !btnWasPressed) {
    btnWasPressed = true;
    btnPressStart = currentMillis;
  } else if (btnState == HIGH && btnWasPressed) {
    btnWasPressed = false;
    unsigned long pressDuration = currentMillis - btnPressStart;
    if (pressDuration > 60) { // Debounce 60ms
      if (pressDuration >= 1000) {
        // Tekan tahan >= 1 detik -> Simulasi Kartu Asing Ditolak
        processNFCEvent(fakeDeniedUID);
      } else {
        // Tekan singkat < 1 detik -> Simulasi Kartu Valid
        processNFCEvent(myCardUID);
      }
    }
  }

  // ---------------------------------------------------------
  // 2C. SIMULASI NFC VIA SERIAL MONITOR (KETIK '1' ATAU '2')
  // ---------------------------------------------------------
  if (Serial.available() > 0) {
    char cmd = Serial.read();
    if (cmd == '1') {
      processNFCEvent(myCardUID);     // Simulasi Kartu Valid
    } else if (cmd == '2') {
      processNFCEvent(fakeDeniedUID); // Simulasi Kartu Ditolak
    }
  }
}