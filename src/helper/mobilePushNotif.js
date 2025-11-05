import { GoogleAuth } from 'google-auth-library';
import notifConfig from "../config/notif-wiku.js";

const PROJECT_ID = notifConfig.project_id;

const getAccessToken = async () => {
  const auth = new GoogleAuth({
    credentials: notifConfig,
    scopes: ['https://www.googleapis.com/auth/firebase.messaging'],
  });

  const accessToken = await auth.getAccessToken();
  return accessToken;
};

export const sendPushNotification = async (fcmToken, title, body) => {
  const accessToken = await getAccessToken();

  const response = await fetch(
    `https://fcm.googleapis.com/v1/projects/${PROJECT_ID}/messages:send`,
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          token: fcmToken,
          notification: {
            title,
            body,
          },
        },
      }),
    }
  );

  const result = await response.json();
  return result
};
