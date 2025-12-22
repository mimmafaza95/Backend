import snmp from "net-snmp";

function createSession(device) {
  if (device.snmpVersion === 'v3') {
    return snmp.createV3Session(device.ipAddress, {
      name: device.v3Username,
      level: snmp.SecurityLevel.authPriv,
      authProtocol: snmp.AuthProtocols[device.v3_auth_protocol],
      authKey: device.v3_auth_password,
      privProtocol: snmp.PrivProtocols[device.v3_priv_protocol],
      privKey: device.v3_priv_password,
    });
  }

  // default v2c
  return snmp.createSession(
    device.ipAddress,
    device.community,
    {
      port: device.snmpPort,
      timeout: device.timeout,
      retries: device.retry,
      version: snmp.Version2c
    }
  );
}

export { createSession };