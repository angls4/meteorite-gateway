// meteorite: the public site (meteorite.run). Set PUBLIC_METEORITE_SITE_URL to point local builds at a
// local site; production uses the default.
// meteorite: the AGPL source of this gateway, the fork on GitHub. PUBLIC_SOURCE_URL overrides it.
export function meteoriteSourceUrl(): string {
  return (
    import.meta.env.PUBLIC_SOURCE_URL ||
    'https://github.com/angls4/meteorite-gateway'
  )
}

export function meteoriteSiteUrl(path = ''): string {
  const base = (
    import.meta.env.PUBLIC_METEORITE_SITE_URL || 'https://meteorite.run'
  ).replace(/\/+$/, '')
  return `${base}${path}`
}
