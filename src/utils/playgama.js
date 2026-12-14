export const PLAYGAMA_CLID = 'p_606e672d-cab4-4d7f-8651-e636430c27e7'

export function getPlaygamaExportUrl(slug) {
  if (!slug) return null
  return `https://playgama.com/export/game/${encodeURIComponent(slug)}?clid=${PLAYGAMA_CLID}`
}
