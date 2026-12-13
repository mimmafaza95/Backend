// ==================== SPLIT SCRIPT STRATEGY ====================
// Generate script terpisah untuk setiap service
// Jalankan dengan scheduler berbeda di MikroTik

const generateHotspotActiveScript = (apiToken, profileHotspot = []) => {
    const baseUrl = process.env.NODE_ENV === 'development'
        ? 'http://171.0.89.78:5000'
        : 'https://api.mybridge.co.id';

    const endpoint = `${baseUrl}/monitoring_receive/hotspot_active`;
    const hsProfileStr = profileHotspot.length > 0 
        ? `,${profileHotspot.map(p => p.trim()).join(',')},` 
        : '';

    return `
# HOTSPOT ACTIVE ONLY
:local endpoint "${endpoint}"
:local token "${apiToken}"
:local routerId [/system identity get name]
:local hsProfileString "${hsProfileStr}"

:local hsActiveJson ""
:local hsActiveSep ""

/ip hotspot active
:foreach h in=[find] do={
    :local user [get $h user]
    
    :if ([:len $user] > 0) do={
        :local profile ""
        :local userId [/ip hotspot user find where name=$user]
        
        :if ([:len $userId] > 0) do={
            :set profile [/ip hotspot user get [:pick $userId 0] profile]
            
            :if ([:len $profile] > 0) do={
                :local needle ("," . $profile . ",")
                
                :if ([:find $hsProfileString $needle] >= 0) do={
                    :local address [get $h address]
                    :local macAddress [get $h mac-address]
                    :local uptime [get $h uptime]
                    :local loginBy [get $h login-by]
                    
                    :set hsActiveJson ($hsActiveJson . $hsActiveSep . "{\\"user\\":\\"" . $user . "\\",\\"address\\":\\"" . $address . "\\",\\"macAddress\\":\\"" . $macAddress . "\\",\\"uptime\\":\\"" . $uptime . "\\",\\"loginBy\\":\\"" . $loginBy . "\\",\\"profile\\":\\"" . $profile . "\\"}")
                    :set hsActiveSep ","
                }
            }
        }
    }
}

:local data ("{\\"routerIdentity\\":\\"" . $routerId . "\\",\\"type\\":\\"hotspotActive\\",\\"data\\":[" . $hsActiveJson . "]}")

:do {
    /tool fetch url=$endpoint http-method=post http-header-field=("Content-Type: application/json","Authorization: " . $token) http-data=$data keep-result=no
} on-error={}
`;
};

const generateHotspotUsersScript = (apiToken, profileHotspot = []) => {
    const baseUrl = process.env.NODE_ENV === 'development'
        ? 'http://171.0.89.78:5000'
        : 'https://api.mybridge.co.id';

    const endpoint = `${baseUrl}/monitoring_receive/hotspot_users`;
    const hsProfileStr = profileHotspot.length > 0 
        ? `,${profileHotspot.map(p => p.trim()).join(',')},` 
        : '';

    return `
# HOTSPOT USERS ONLY
:local endpoint "${endpoint}"
:local token "${apiToken}"
:local routerId [/system identity get name]
:local hsProfileString "${hsProfileStr}"

:local hsUserJson ""
:local hsUserSep ""

/ip hotspot user
:foreach u in=[find] do={
    :local profile [get $u profile]
    
    :if ([:len $profile] > 0) do={
        :local needle ("," . $profile . ",")
        
        :if ([:find $hsProfileString $needle] >= 0) do={
            :local name [get $u name]
            :local server [get $u server]
            :local disabled [get $u disabled]
            :local comment [get $u comment]
            :local bytesIn [get $u bytes-in]
            :local bytesOut [get $u bytes-out]
            
            :if ([:typeof $server] = "nil") do={ :set server "all" }
            :if ([:typeof $comment] = "nil") do={ :set comment "" }

            :set hsUserJson ($hsUserJson . $hsUserSep . "{\\"name\\":\\"" . $name . "\\",\\"profile\\":\\"" . $profile . "\\",\\"server\\":\\"" . $server . "\\",\\"disabled\\":\\"" . $disabled . "\\",\\"comment\\":\\"" . $comment . "\\",\\"bytesIn\\":\\"" . $bytesIn . "\\",\\"bytesOut\\":\\"" . $bytesOut . "\\"}")
            :set hsUserSep ","
        }
    }
}

:local data ("{\\"routerIdentity\\":\\"" . $routerId . "\\",\\"type\\":\\"hotspotUsers\\",\\"data\\":[" . $hsUserJson . "]}")

:do {
    /tool fetch url=$endpoint http-method=post http-header-field=("Content-Type: application/json","Authorization: " . $token) http-data=$data keep-result=no
} on-error={}
`;
};

const generatePPPActiveScript = (apiToken, profilePppoe = []) => {
    const baseUrl = process.env.NODE_ENV === 'development'
        ? 'http://171.0.89.78:5000'
        : 'https://api.mybridge.co.id';

    const endpoint = `${baseUrl}/monitoring_receive/ppp_active`;
    const pppProfileStr = profilePppoe.length > 0 
        ? `,${profilePppoe.map(p => p.trim()).join(',')},` 
        : '';

    return `
# PPP ACTIVE ONLY
:local endpoint "${endpoint}"
:local token "${apiToken}"
:local routerId [/system identity get name]
:local pppProfileString "${pppProfileStr}"

:local pppActiveJson ""
:local pppActiveSep ""

/ppp active
:foreach p in=[find] do={
    :local name [get $p name]
    
    :if ([:len $name] > 0) do={
        :local profile ""
        :local secretId [/ppp secret find where name=$name]
        
        :if ([:len $secretId] > 0) do={
            :set profile [/ppp secret get [:pick $secretId 0] profile]

            :if ([:len $profile] > 0) do={
                :local needle ("," . $profile . ",")

                :if ([:find $pppProfileString $needle] >= 0) do={
                    :local service [get $p service]
                    :local address [get $p address]
                    :local uptime [get $p uptime]
                    :local callerMask [get $p caller-mask]
                    
                    :if ([:typeof $service] = "nil") do={ :set service "" }
                    :if ([:typeof $callerMask] = "nil") do={ :set callerMask "" }

                    :set pppActiveJson ($pppActiveJson . $pppActiveSep . "{\\"name\\":\\"" . $name . "\\",\\"service\\":\\"" . $service . "\\",\\"callerMask\\":\\"" . $callerMask . "\\",\\"address\\":\\"" . $address . "\\",\\"uptime\\":\\"" . $uptime . "\\",\\"profile\\":\\"" . $profile . "\\"}")
                    :set pppActiveSep ","
                }
            }
        }
    }
}

:local data ("{\\"routerIdentity\\":\\"" . $routerId . "\\",\\"type\\":\\"pppActive\\",\\"data\\":[" . $pppActiveJson . "]}")

:do {
    /tool fetch url=$endpoint http-method=post http-header-field=("Content-Type: application/json","Authorization: " . $token) http-data=$data keep-result=no
} on-error={}
`;
};

const generatePPPUsersScript = (apiToken, profilePppoe = []) => {
    const baseUrl = process.env.NODE_ENV === 'development'
        ? 'http://171.0.89.78:5000'
        : 'https://api.mybridge.co.id';

    const endpoint = `${baseUrl}/monitoring_receive/ppp_users`;
    const pppProfileStr = profilePppoe.length > 0 
        ? `,${profilePppoe.map(p => p.trim()).join(',')},` 
        : '';

    return `
# PPP USERS ONLY
:local endpoint "${endpoint}"
:local token "${apiToken}"
:local routerId [/system identity get name]
:local pppProfileString "${pppProfileStr}"

:local pppUserJson ""
:local pppUserSep ""

/ppp secret
:foreach s in=[find] do={
    :local profile [get $s profile]
    
    :if ([:len $profile] > 0) do={
        :local needle ("," . $profile . ",")

        :if ([:find $pppProfileString $needle] >= 0) do={
            :local name [get $s name]
            :local service [get $s service]
            :local disabled [get $s disabled]
            :local comment [get $s comment]
            :local remoteAddress [get $s remote-address]
            :local bytesIn [get $s bytes-in]
            :local bytesOut [get $s bytes-out]
            
            :if ([:typeof $service] = "nil") do={ :set service "any" }
            :if ([:typeof $comment] = "nil") do={ :set comment "" }
            :if ([:typeof $remoteAddress] = "nil") do={ :set remoteAddress "" }

            :set pppUserJson ($pppUserJson . $pppUserSep . "{\\"name\\":\\"" . $name . "\\",\\"profile\\":\\"" . $profile . "\\",\\"service\\":\\"" . $service . "\\",\\"disabled\\":\\"" . $disabled . "\\",\\"comment\\":\\"" . $comment . "\\",\\"remoteAddress\\":\\"" . $remoteAddress . "\\",\\"bytesIn\\":\\"" . $bytesIn . "\\",\\"bytesOut\\":\\"" . $bytesOut . "\\"}")
            :set pppUserSep ","
        }
    }
}

:local data ("{\\"routerIdentity\\":\\"" . $routerId . "\\",\\"type\\":\\"pppUsers\\",\\"data\\":[" . $pppUserJson . "]}")

:do {
    /tool fetch url=$endpoint http-method=post http-header-field=("Content-Type: application/json","Authorization: " . $token) http-data=$data keep-result=no
} on-error={}
`;
};

const generateQueueScript = (apiToken) => {
    const baseUrl = process.env.NODE_ENV === 'development'
        ? 'http://171.0.89.78:5000'
        : 'https://api.mybridge.co.id';

    const endpoint = `${baseUrl}/monitoring_receive/queues`;

    return `
# QUEUE SIMPLE ONLY
:local endpoint "${endpoint}"
:local token "${apiToken}"
:local routerId [/system identity get name]

:local qJson ""
:local qSep ""

/queue simple
:foreach qId in=[find] do={
    :local name [get $qId name]
    :local target [get $qId target]
    :local maxLimit [get $qId max-limit]
    :local disabled [get $qId disabled]
    :local bytes [get $qId bytes]

    :if ([:typeof $bytes] = "nil") do={ :set bytes "0/0" }

    :if ([:len $name] > 0) do={
        :set qJson ($qJson . $qSep . "{\\"name\\":\\"" . $name . "\\",\\"target\\":\\"" . $target . "\\",\\"maxLimit\\":\\"" . $maxLimit . "\\",\\"disabled\\":\\"" . $disabled . "\\",\\"bytes\\":\\"" . $bytes . "\\"}")
        :set qSep ","
    }
}

:local data ("{\\"routerIdentity\\":\\"" . $routerId . "\\",\\"type\\":\\"queues\\",\\"data\\":[" . $qJson . "]}")

:do {
    /tool fetch url=$endpoint http-method=post http-header-field=("Content-Type: application/json","Authorization: " . $token) http-data=$data keep-result=no
} on-error={}
`;
};

// ==================== HELPER FUNCTION ====================

const generateAllSplitScripts = (apiToken, memberTypes, profileHotspot, profilePppoe) => {
    const scripts = {};

    if (memberTypes.includes('hotspot')) {
        scripts.hotspotActive = generateHotspotActiveScript(apiToken, profileHotspot);
        scripts.hotspotUsers = generateHotspotUsersScript(apiToken, profileHotspot);
    }

    if (memberTypes.includes('pppoe')) {
        scripts.pppActive = generatePPPActiveScript(apiToken, profilePppoe);
        scripts.pppUsers = generatePPPUsersScript(apiToken, profilePppoe);
    }

    scripts.queues = generateQueueScript(apiToken);

    return scripts;
};

// Generate MikroTik Scheduler Commands
const generateSchedulerCommands = (scriptNames) => {
    const commands = [];

    // Hotspot Active - setiap 5 menit di menit ke 0,5,10,15...
    if (scriptNames.hotspotActive) {
        commands.push(`
/system scheduler add name="monitor-hotspot-active" interval=5m start-time=00:00:00 on-event="${scriptNames.hotspotActive}"
        `.trim());
    }

    // Hotspot Users - setiap 30 menit di menit ke 2
    if (scriptNames.hotspotUsers) {
        commands.push(`
/system scheduler add name="monitor-hotspot-users" interval=30m start-time=00:02:00 on-event="${scriptNames.hotspotUsers}"
        `.trim());
    }

    // PPP Active - setiap 5 menit di menit ke 1,6,11,16...
    if (scriptNames.pppActive) {
        commands.push(`
/system scheduler add name="monitor-ppp-active" interval=5m start-time=00:01:00 on-event="${scriptNames.pppActive}"
        `.trim());
    }

    // PPP Users - setiap 30 menit di menit ke 3
    if (scriptNames.pppUsers) {
        commands.push(`
/system scheduler add name="monitor-ppp-users" interval=30m start-time=00:03:00 on-event="${scriptNames.pppUsers}"
        `.trim());
    }

    // Queue - setiap 15 menit di menit ke 4,19,34,49
    if (scriptNames.queues) {
        commands.push(`
/system scheduler add name="monitor-queues" interval=15m start-time=00:04:00 on-event="${scriptNames.queues}"
        `.trim());
    }

    return commands.join('\n\n');
};

export {
    generateHotspotActiveScript,
    generateHotspotUsersScript,
    generatePPPActiveScript,
    generatePPPUsersScript,
    generateQueueScript,
    generateAllSplitScripts,
    generateSchedulerCommands
};