import type { BibleVersion } from './types'

export type BibleLicenseType = 'public_domain' | 'licensed' | 'user_imported'
export type BibleAccessMode = 'embedded' | 'api' | 'user_imported'

export interface BibleVersionCatalogEntry extends Omit<BibleVersion, 'id'> {
  licenseType: BibleLicenseType
  accessMode: BibleAccessMode
  copyright: string
  bundled?: boolean
}

export const BIBLE_VERSION_CATALOG: BibleVersionCatalogEntry[] = [
  { code: 'LSG', name: 'Louis Segond 1910', language: 'fr', licenseType: 'public_domain', accessMode: 'embedded', copyright: 'Domaine public', bundled: true },
  { code: 'SEM', name: 'Bible du Semeur', language: 'fr', licenseType: 'licensed', accessMode: 'user_imported', copyright: 'Licence requise' },
  { code: 'S21', name: 'Bible Segond 21', language: 'fr', licenseType: 'licensed', accessMode: 'embedded', copyright: '2007 Société Biblique de Genève. Tous droits réservés.', bundled: true },
  { code: 'CLB', name: 'Colombe', language: 'fr', licenseType: 'licensed', accessMode: 'embedded', copyright: 'Alliance biblique française', bundled: true },
  { code: 'DRB', name: 'Darby', language: 'fr', licenseType: 'public_domain', accessMode: 'embedded', copyright: 'Domaine public', bundled: true },
  { code: 'Sacy', name: 'Évangile de Saint Matthieu 1855, de Sacy', language: 'fr', licenseType: 'public_domain', accessMode: 'user_imported', copyright: 'Domaine public' },
  { code: 'FRC97', name: 'Français courant', language: 'fr', licenseType: 'licensed', accessMode: 'embedded', copyright: 'French Bible Society', bundled: true },
  { code: 'BDS', name: 'La Bible du Semeur 2015', language: 'fr', licenseType: 'licensed', accessMode: 'embedded', copyright: 'Copyright © 1992, 1999 by Biblica, Inc. Used by permission. All rights reserved worldwide.', bundled: true },
  { code: 'BEX', name: 'La Bible expliquée', language: 'fr', licenseType: 'licensed', accessMode: 'user_imported', copyright: 'Licence requise' },
  { code: 'THU', name: 'Lou Saint Evaindgile Suvant Saint Maitthieu 1864', language: 'fr', licenseType: 'public_domain', accessMode: 'user_imported', copyright: 'Domaine public' },
  { code: 'FMAR', name: 'Martin 1744', language: 'fr', licenseType: 'public_domain', accessMode: 'embedded', copyright: 'Domaine public', bundled: true },
  { code: 'NBS', name: 'Nouvelle Bible Segond', language: 'fr', licenseType: 'licensed', accessMode: 'embedded', copyright: 'Alliance biblique française', bundled: true },
  { code: 'NEG79', name: 'Nouvelle Édition de Genève 1979', language: 'fr', licenseType: 'licensed', accessMode: 'user_imported', copyright: 'Licence requise' },
  { code: 'NFC', name: 'Nouvelle Français courant', language: 'fr', licenseType: 'licensed', accessMode: 'user_imported', copyright: 'Licence requise' },
  { code: 'OST', name: 'Ostervald 1996', language: 'fr', licenseType: 'public_domain', accessMode: 'embedded', copyright: 'Domaine public', bundled: true },
  { code: 'PDV', name: 'Parole de Vie', language: 'fr', licenseType: 'licensed', accessMode: 'embedded', copyright: 'Alliance biblique française', bundled: true },
  { code: 'PV', name: 'Parole Vivante', language: 'fr', licenseType: 'licensed', accessMode: 'user_imported', copyright: 'Licence requise' },
  { code: 'TFM', name: 'Traduction Française de Modèle', language: 'fr', licenseType: 'licensed', accessMode: 'user_imported', copyright: 'Licence requise' },
  { code: 'TOB', name: 'Traduction Œcuménique de la Bible', language: 'fr', licenseType: 'licensed', accessMode: 'embedded', copyright: 'Alliance biblique française', bundled: true },
  { code: 'KJV', name: 'King James Version', language: 'en', licenseType: 'public_domain', accessMode: 'embedded', copyright: 'Public domain', bundled: true },
  { code: 'WEB', name: 'World English Bible', language: 'en', licenseType: 'public_domain', accessMode: 'embedded', copyright: 'Public domain', bundled: true },
  { code: 'ASV', name: 'American Standard Version 1901', language: 'en', licenseType: 'public_domain', accessMode: 'embedded', copyright: 'Public domain', bundled: true }
]

export const BUNDLED_BIBLE_CODES = BIBLE_VERSION_CATALOG.filter((v) => v.bundled).map((v) => v.code)

export const BIBLE_VERSION_ORDER = new Map(BIBLE_VERSION_CATALOG.map((v, i) => [v.code, i] as const))

export const bibleVersionByCode = (code: string): BibleVersionCatalogEntry | undefined =>
  BIBLE_VERSION_CATALOG.find((v) => v.code === code)
