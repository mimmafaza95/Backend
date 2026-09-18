import axios from 'axios';

const token = 'EAAWKq1BeHt4BSh2uAU7OOWOWTojxiZC4jxb0vZAwsVfDxQa5uUiG3RZCA8ems8Sm78ysBiHqWFZAtfwlCZCbZA0yvTNFrUl7UzfKrMBgZBjdgxDvahNKOEt8n2diRpLGHxAZBAFgua2qBR2ejFbU0tfxLSTkSp9rW6idkhLZB0tW91Ssy4i3puPj6aDiKKVJGzrcUeQZDZD';
const wabaId = '2318221185658086';

console.log('=== CEK TEMPLATE YANG TERSEDIA DI WABA ===');
console.log(`WABA ID: ${wabaId}`);
console.log('');

try {
  const response = await axios({
    method: 'GET',
    url: `https://graph.facebook.com/v22.0/${wabaId}/message_templates`,
    headers: {
      Authorization: `Bearer ${token}`,
    },
    params: {
      limit: 100,
    },
  });

  const templates = response.data.data || [];
  console.log(`✅ Ditemukan ${templates.length} template:`);
  console.log('');

  templates.forEach((t, i) => {
    const status = t.status || '-';
    const lang = t.language || '-';
    const components = (t.components || []).map(c => c.type).join(', ');
    console.log(`  ${i + 1}. [${status}] ${t.name} (${lang}) | Components: ${components || 'none'}`);
  });

  console.log('\n=== SELESAI ===');
} catch (error) {
  console.log('❌ Error:');
  if (error.response) {
    console.log(`HTTP ${error.response.status}`);
    console.log(JSON.stringify(error.response.data, null, 2));
  } else {
    console.log(error.message);
  }
}
