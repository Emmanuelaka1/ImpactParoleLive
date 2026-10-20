import type { NetworkInterfaceInfo } from 'os'
import { describe, expect, it } from 'vitest'
import { privateIpv4 } from '../src/main/lan'

const ipv4 = (address: string, internal = false): NetworkInterfaceInfo => ({
  address,
  netmask: '255.255.255.0',
  family: 'IPv4',
  mac: '00:00:00:00:00:00',
  internal,
  cidr: `${address}/24`
})

describe('adresse du poste sur le réseau local', () => {
  it('préfère le Wi-Fi à l’adaptateur WSL listé en premier sous Windows', () => {
    expect(privateIpv4({
      'vEthernet (WSL)': [ipv4('172.24.80.1')],
      'Loopback Pseudo-Interface 1': [ipv4('127.0.0.1', true)],
      'Wi-Fi': [ipv4('192.168.1.42')]
    })).toBe('192.168.1.42')
  })

  it('écarte les adresses publiques ou internes et renvoie null sans réseau privé', () => {
    expect(privateIpv4({
      Ethernet: [ipv4('203.0.113.7')],
      lo: [ipv4('127.0.0.1', true)]
    })).toBeNull()
    expect(privateIpv4({ Ethernet: [ipv4('10.0.0.12')], 'Docker Desktop': [ipv4('192.168.65.1')] })).toBe('10.0.0.12')
  })
})
