#include "api/health_json.h"

#include <Arduino.h>
#include <WiFi.h>

#include "display/oled.h"
#include "firmware_version.h"
#include "hardware/chip_temp.h"
#include "hardware/i2c_health.h"
#include "network/wifi_connect.h"
#include "settings/settings.h"

namespace {

void writeI2cDevice(JsonObject out, const I2cDeviceHealth& device) {
  out["ok"] = device.ok;
  out["faults"] = device.faults;
  out["recoveries"] = device.recoveries;
  out["last_fault_ms"] = device.lastFaultMs;
}

}  // namespace

void apiHealthJson(JsonDocument& doc) {
  const bool connected = WiFi.status() == WL_CONNECTED;
  const bool provisioning = wifiProvisioningMode();

  doc["version"] = FW_VERSION;
  doc["uptime_ms"] = millis();
  doc["free_heap"] = ESP.getFreeHeap();
  doc["heap_size"] = ESP.getHeapSize();

  float tempC = 0.0f;

  if (chipTempCelsius(&tempC)) {
    doc["cpu_temp_c"] = serialized(String(tempC, 1));
  } else {
    doc["cpu_temp_c"] = nullptr;
  }

  JsonObject wifi = doc["wifi"].to<JsonObject>();
  wifi["connected"] = connected;
  wifi["ip"] = connected ? wifiIpText() : "";
  wifi["rssi"] = connected ? WiFi.RSSI() : 0;
  wifi["hostname"] = wifiMdnsHostname();

  doc["wifi_configured"] = settingsWifiConfigured();
  doc["link_mode"] = settingsLinkMode();
  doc["provisioning"] = provisioning;
  doc["setup_ap_ssid"] = provisioning ? wifiApSsid() : "";
  doc["setup_ap_ip"] = provisioning ? wifiApIpText() : "";
  doc["oled"] = oledAvailable;

  const I2cHealth bus = i2cHealth();
  JsonObject i2c = doc["i2c"].to<JsonObject>();
  i2c["ok"] = bus.ok;
  writeI2cDevice(i2c["pca9685"].to<JsonObject>(), bus.servoDriver);
  writeI2cDevice(i2c["oled"].to<JsonObject>(), bus.oled);
}
