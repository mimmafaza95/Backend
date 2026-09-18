import axios from 'axios';

// Device data dari DB
const device = {
  id: 1105,
  name: 'CS taffnet',
  number: '081953731984',
  deviceType: 'official',
  token: 'EAAWKq1BeHt4BSh2uAU7OOWOWTojxiZC4jxb0vZAwsVfDxQa5uUiG3RZCA8ems8Sm78ysBiHqWFZAtfwlCZCbZA0yvTNFrUl7UzfKrMBgZBjdgxDvahNKOEt8n2diRpLGHxAZBAFgua2qBR2ejFbU0tfxLSTkSp9rW6idkhLZB0tW91Ssy4i3puPj6aDiKKVJGzrcUeQZDZD',
  phoneNumberId: '1293431440523358',
  wabaId: '2318221185658086',
};

// Target
const targetNumber = '6281321494999';
const templateName = 'hello_world';

// Format nomor (sama seperti backend)
let formattedNumber = targetNumber.replace(/[^0-9]/g, '');
if (formattedNumber.startsWith('0')) {
  formattedNumber = '62' + formattedNumber.slice(1);
} else if (formattedNumber.startsWith('8')) {
  formattedNumber = '62' + formattedNumber;
}

console.log('=== SIMULASI KIRIM WA ===');
console.log(`Device    : ${device.name} (ID: ${device.id})`);
console.log(`Type      : ${device.deviceType}`);
console.log(`Nomor Asli: ${targetNumber}`);
console.log(`Formatted : ${formattedNumber}`);
console.log(`Template  : ${templateName}`);
console.log(`PhoneID   : ${device.phoneNumberId}`);
console.log(`WABA ID   : ${device.wabaId}`);
console.log('');

// Bangun payload (sama sepertiWhatsapClient.sendMessage untuk official + hello_world)
const messageData = {
  type: 'template',
  template: {
    name: templateName,
    language: { code: 'en_US' },
    // hello_world: tanpa components (template bawaan Meta)
  },
};

const requestBody = {
  messaging_product: 'whatsapp',
  recipient_type: 'individual',
  to: formattedNumber,
  ...messageData,
};

console.log('=== REQUEST PAYLOAD ===');
console.log(JSON.stringify(requestBody, null, 2));
console.log('');

// Kirim ke Meta Graph API
const url = `https://graph.facebook.com/v22.0/${device.phoneNumberId}/messages`;

console.log(`=== KIRIM KE: ${url} ===`);
console.log('');

try {
  const response = await axios({
    method: 'POST',
    url: url,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${device.token}`,
    },
    data: requestBody,
    timeout: 30000,
  });

  console.log('=== RESPONS Meta ===');
  console.log(JSON.stringify(response.data, null, 2));
  console.log('');
  console.log('✅ Pesan berhasil dikirim!');
  if (response.data?.messages?.[0]?.id) {
    console.log(`Message ID: ${response.data.messages[0].id}`);
  }
} catch (error) {
  console.log('=== ERROR ===');
  if (error.response) {
    console.log(`HTTP Status: ${error.response.status}`);
    console.log(JSON.stringify(error.response.data, null, 2));
  } else {
    console.log(error.message);
  }
  console.log('');
  console.log('❌ Pesan gagal dikirim');
}
