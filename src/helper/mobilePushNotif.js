import { GoogleAuth } from 'google-auth-library';
import notifConfig from "../config/notif-gateway.js";

const PROJECT_ID = notifConfig.project_id;

const getAccessToken = async () => {
  const auth = new GoogleAuth({
    credentials: notifConfig,
    scopes: ['https://www.googleapis.com/auth/firebase.messaging'],
  });

  const accessToken = await auth.getAccessToken();
  return accessToken;
};

export const sendPushNotification = async (fcmToken, title, body, data = {}) => {
  const accessToken = await getAccessToken();

  // Ensure all values in 'data' are strings (required by FCM V1)
  const sanitizedData = {};
  for (const key in data) {
    if (data[key] !== undefined && data[key] !== null) {
      sanitizedData[key] = String(data[key]);
    }
  }

  const response = await fetch(
    `https://fcm.googleapis.com/v1/projects/${PROJECT_ID}/messages:send`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: {
          token: fcmToken,
          notification: {
            title,
            body,
          },
          data: sanitizedData, 
          android: {
            priority: "high", // Critical for wake-up apps
          },
        },
      }),
    }
  );

  const result = await response.json();
  if (!response.ok) {
    console.error("❌ Google FCM API Error:", JSON.stringify(result, null, 2));
    throw new Error(result.error?.message || "Gagal mengirim notifikasi via FCM");
  }

  console.log("✅ Google FCM Response:", JSON.stringify(result, null, 2));
  return result;
};
