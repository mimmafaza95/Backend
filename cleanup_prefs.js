import Users from './src/models/Users.js';

async function cleanup() {
  try {
    const user = await Users.findByPk(2);
    if (!user) {
      console.log("User not found");
      process.exit(1);
    }

    let prefs = user.preferences;
    if (typeof prefs === 'string') {
      try {
        prefs = JSON.parse(prefs);
      } catch (e) {
        console.log("Not a JSON string");
      }
    }

    if (typeof prefs === 'object' && prefs !== null) {
      const keys = Object.keys(prefs);
      const numericKeys = keys.filter(k => !isNaN(k)).map(Number).sort((a, b) => a - b);
      
      if (numericKeys.length > 100) {
        console.log(`Detected ${numericKeys.length} numeric keys. Attempting recovery...`);
        let recoveredStr = "";
        for (let i = 0; i <= Math.max(...numericKeys); i++) {
          if (prefs[i] !== undefined) recoveredStr += prefs[i];
        }
        
        try {
          const recoveredObj = JSON.parse(recoveredStr);
          console.log("Recovery successful!");
          
          // Merge with dashboardLayout if it exists in the messy object
          if (prefs.dashboardLayout) {
             recoveredObj.dashboardLayout = prefs.dashboardLayout;
          }
          
          user.preferences = recoveredObj;
          await user.save();
          console.log("Saved recovered preferences.");
        } catch (e) {
          console.log("Recovery failed, string was not valid JSON. Cleaning up junk keys anyway.");
          const cleanObj = {};
          if (prefs.dashboardLayout) cleanObj.dashboardLayout = prefs.dashboardLayout;
          // Keep other non-numeric keys
          for (const k of keys) {
            if (isNaN(k)) cleanObj[k] = prefs[k];
          }
          user.preferences = cleanObj;
          await user.save();
          console.log("Saved cleaned preferences (kept only non-numeric keys).");
        }
      } else {
        console.log("No massive junk detected.");
      }
    }
    process.exit(0);
  } catch (e) {
    console.error(e);
    process.exit(1);
  }
}

cleanup();
