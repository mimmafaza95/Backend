import dotenv from "dotenv";
dotenv.config();

import WhatsappClient from "../src/helper/WhatsapClient.js";

const originalFindOne = (await import("../src/models/WhatsappModule.js")).default;

function mockFindOne(device) {
  originalFindOne.findOne = async (opts) => {
    if (opts?.where?.token || opts?.where?.id) return device;
    return null;
  };
}

async function testNonWaba() {
  console.log("═══════════════════════════════════════════");
  console.log("  TEST 1: Non-WABA General (Plain Text)   ");
  console.log("═══════════════════════════════════════════\n");

  const device = {
    id: 999,
    token: "my-api-key-123",
    deviceType: "general",
    isWaba: false,
    apiUrl: "https://httpbin.org/post",
    apiMethod: "POST",
    apiHeaders: JSON.stringify({
      "Authorization": "Bearer [token]",
      "X-Device-Id": "[device_id]"
    }),
    apiPayloadTemplate: JSON.stringify({
      to: "[number]",
      body: "[message]"
    })
  };

  mockFindOne(device);

  const target = [{
    number: "62895626930305",
    message: "Halo, ini test plain text dari General API!",
    templateName: "ignored_for_non_waba",
    parameters: ["ignored"]
  }];

  console.log("Payload Template:", device.apiPayloadTemplate);
  console.log("");

  const result = await WhatsappClient.sendMessage(target, device.token);

  console.log("Result:");
  console.log("  Success:", result.success);
  console.log("  Message:", result.message);
  console.log("");

  if (!result.success) {
    console.log("  ❌ TEST 1 GAGAL\n");
    return false;
  }
  console.log("  ✅ TEST 1 BERHASIL\n");
  return true;
}

async function testWaba() {
  console.log("═══════════════════════════════════════════");
  console.log("  TEST 2: WABA General (Template + Params) ");
  console.log("═══════════════════════════════════════════\n");

  const device = {
    id: 998,
    token: "waba-api-key-456",
    deviceType: "general",
    isWaba: true,
    apiUrl: "https://httpbin.org/post",
    apiMethod: "POST",
    apiHeaders: JSON.stringify({
      "Authorization": "Bearer [token]"
    }),
    apiPayloadTemplate: JSON.stringify({
      phone_number: "[number]",
      channel: "whatsapp",
      message_type: "template",
      template: {
        name: "[template_name]",
        language: { code: "id" },
        components: [
          { type: "BODY", parameters: "[parameters_json]" }
        ]
      }
    })
  };

  mockFindOne(device);

  const target = [{
    number: "62895626930305",
    message: "Test message WABA",
    templateName: "test_wiku_vendor",
    parameters: [
      { type: "text", text: "Parameter 1 dari Wiku" }
    ]
  }];

  console.log("Payload Template:", device.apiPayloadTemplate);
  console.log("");

  const result = await WhatsappClient.sendMessage(target, device.token);

  console.log("Result:");
  console.log("  Success:", result.success);
  console.log("  Message:", result.message);
  console.log("");

  if (!result.success) {
    console.log("  ❌ TEST 2 GAGAL\n");
    return false;
  }
  console.log("  ✅ TEST 2 BERHASIL\n");
  return true;
}

async function testNoPayloadTemplate() {
  console.log("═══════════════════════════════════════════");
  console.log("  TEST 3: General tanpa Payload Template   ");
  console.log("═══════════════════════════════════════════\n");

  const device = {
    id: 997,
    token: "simple-key",
    deviceType: "general",
    isWaba: false,
    apiUrl: "https://httpbin.org/post",
    apiMethod: "POST",
    apiHeaders: null,
    apiPayloadTemplate: null
  };

  mockFindOne(device);

  const target = [{
    number: "62895626930305",
    message: "Test tanpa payload template"
  }];

  const result = await WhatsappClient.sendMessage(target, device.token);

  console.log("Result:");
  console.log("  Success:", result.success);
  console.log("  Message:", result.message);
  console.log("");

  if (!result.success) {
    console.log("  ❌ TEST 3 GAGAL\n");
    return false;
  }
  console.log("  ✅ TEST 3 BERHASIL\n");
  return true;
}

async function testEmptyToken() {
  console.log("═══════════════════════════════════════════");
  console.log("  TEST 4: General tanpa Token (auto-gen)   ");
  console.log("═══════════════════════════════════════════\n");

  const device = {
    id: 996,
    token: "auto-generated-token-xyz",
    deviceType: "general",
    isWaba: false,
    apiUrl: "https://httpbin.org/post",
    apiMethod: "POST",
    apiHeaders: JSON.stringify({ "X-Custom": "static-value" }),
    apiPayloadTemplate: JSON.stringify({ to: "[number]", text: "[message]" })
  };

  mockFindOne(device);

  const target = [{
    number: "62895626930305",
    message: "Test tanpa token user"
  }];

  const result = await WhatsappClient.sendMessage(target, device.token);

  console.log("Result:");
  console.log("  Success:", result.success);
  console.log("  Message:", result.message);
  console.log("");

  if (!result.success) {
    console.log("  ❌ TEST 4 GAGAL\n");
    return false;
  }
  console.log("  ✅ TEST 4 BERHASIL\n");
  return true;
}

async function run() {
  const results = [];
  results.push(await testNonWaba());
  results.push(await testWaba());
  results.push(await testNoPayloadTemplate());
  results.push(await testEmptyToken());

  console.log("═══════════════════════════════════════════");
  console.log("  HASIL AKHIR                              ");
  console.log("═══════════════════════════════════════════");
  console.log(`  Test 1 (Non-WABA)      : ${results[0] ? "✅ PASS" : "❌ FAIL"}`);
  console.log(`  Test 2 (WABA Template) : ${results[1] ? "✅ PASS" : "❌ FAIL"}`);
  console.log(`  Test 3 (No Template)   : ${results[2] ? "✅ PASS" : "❌ FAIL"}`);
  console.log(`  Test 4 (Empty Token)   : ${results[3] ? "✅ PASS" : "❌ FAIL"}`);
  console.log("");

  const allPass = results.every(r => r);
  console.log(allPass ? "  🎉 SEMUA TEST BERHASIL!" : "  ⚠️ ADA TEST YANG GAGAL");
  process.exit(allPass ? 0 : 1);
}

run();
