const params = new URLSearchParams(location.search)

export const boot = {
  entry: params.get('entry'),
  theme: params.get('theme'),
  hold: params.get('hold') === '1',
}

if (boot.entry || boot.theme || boot.hold) {
  params.delete('entry')
  params.delete('theme')
  params.delete('hold')
  const query = params.toString()
  history.replaceState(null, '', location.pathname + (query ? `?${query}` : '') + location.hash)
}
