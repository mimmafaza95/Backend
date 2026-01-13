import snmp from 'net-snmp'
import cron from 'node-cron'

class MikroTikMonitor {
  constructor({ companies = [], pollInterval = '*/5 * * * *' }) {
    this.companies = companies
    this.pollInterval = pollInterval
    this.cronJob = null
    this.activeData = new Map()
  }

  OID = {
    queueSimple: {
      name: '1.3.6.1.4.1.14988.1.1.2.1.1.2',
      target: '1.3.6.1.4.1.14988.1.1.2.1.1.3',
      bytesIn: '1.3.6.1.4.1.14988.1.1.2.1.1.7',
      bytesOut: '1.3.6.1.4.1.14988.1.1.2.1.1.8'
    }
  }

  start() {
    console.log('🚀 MikroTik Monitor Started')
    console.log(`⏱ Interval: ${this.pollInterval}`)
    console.log('----------------------------------')

    this.runOnce()

    this.cronJob = cron.schedule(this.pollInterval, async () => {
      console.log('\n⏰ Cron triggered:', new Date().toLocaleString())
      await this.runOnce()
    })
  }

  stop() {
    if (this.cronJob) {
      this.cronJob.stop()
      console.log('🛑 MikroTik Monitor stopped')
    }
  }

  async runOnce() {
    for (const company of this.companies) {
      for (const device of company.devices) {
        console.log(`🔍 [${company.name}] ${device.name} (${device.host})`)
        try {
          const data = await this.monitorDevice(device, company.id)
          console.log(`✅ Done: ${device.name}`)
        } catch (err) {
          console.error(`❌ Error ${device.name}:`, err.message)
        }
      }
    }
  }

  createSession(device) {
    return snmp.createSession(device.host, device.community, {
      version: snmp.Version2c,
      timeout: 5000,
      retries: 1
    })
  }

  walkTable(session, oidMap) {
    return new Promise((resolve) => {
      const result = new Map()
      const entries = Object.entries(oidMap)
      let finished = 0

      entries.forEach(([key, oid]) => {
        session.subtree(
          oid,
          (varbind) => {
            // 🔒 GUARD SUPER KETAT (WAJIB ADA)
            if (!varbind) return
            if (!varbind.oid) return
            if (snmp.isVarbindError(varbind)) return
            if (!varbind.oid.startsWith(oid)) return

            let index
            try {
              index = varbind.oid.substring(oid.length + 1)
            } catch (e) {
              return
            }

            let value = varbind.value
            if (Buffer.isBuffer(value)) value = value.toString()

            if (!result.has(index)) result.set(index, {})
            result.get(index)[key] = value
          },
          (err) => {
            if (err) {
              console.error(`SNMP walk error for ${oid}:`, err.message)
            }

            finished++
            if (finished === entries.length) {
              resolve(Array.from(result.values()))
            }
          }
        )
      })
    })
  }

  walkQueueTable(session) {
    return new Promise((resolve, reject) => {
      const result = {}
      const baseOid = '1.3.6.1.4.1.14988.1.1.2.1.1'

      session.subtree(
        baseOid,
        (varbind) => {
          if (!varbind || !varbind.oid) return
          if (snmp.isVarbindError(varbind)) return

          let value = varbind.value
          if (Buffer.isBuffer(value)) value = value.toString()

          const parts = varbind.oid.split('.')

          // field = angka sebelum index
          const field = parts[parts.length - 2]
          const index = parts[parts.length - 1]

          if (!result[index]) result[index] = {}

          switch (field) {
            case '2':
              result[index].name = value
              break
            case '3':
              result[index].target = value
              break
            case '7':
              result[index].bytesIn = Number(value)
              break
            case '8':
              result[index].bytesOut = Number(value)
              break
          }
        },
        (err) => {
          if (err) {
            console.error('SNMP walk error:', err.message)
            return resolve([])
          }

          const data = Object.values(result).filter(r => r.name)
          resolve(data)
        }
      )
    })
  }



  async fetchQueueSimple(session) {
    const rows = await this.walkQueueTable(session)

    return rows.map(r => ({
      type: 'queue_simple',
      name: r.name || null,
      target: r.target || null,
      bytesIn: Number(r.bytesIn || 0),
      bytesOut: Number(r.bytesOut || 0)
    }))
  }


  // =========================
  // DEVICE MONITOR
  // =========================
  async monitorDevice(device, companyId) {
    const session = this.createSession(device)

    try {
      const queueSimple = await this.fetchQueueSimple(session)

      const data = {
        companyId,
        deviceId: device.id,
        deviceName: device.name,
        timestamp: new Date().toISOString(),
        queueSimple
      }

      this.activeData.set(`${companyId}-${device.id}`, data)
      return data

    } catch (err) {
      console.error('monitorDevice error:', err.message)
      return null
    } finally {
      session.close()   // ✅ TUTUP DI SINI SAJA
    }
  }

}

export default MikroTikMonitor
