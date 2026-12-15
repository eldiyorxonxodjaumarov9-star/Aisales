/** Application mode. Anything other than an explicit `live` is demo, so the Vercel demo never changes by accident. */
export type AppMode = 'demo' | 'live'

export const APP_MODE: AppMode = import.meta.env.VITE_APP_MODE === 'live' ? 'live' : 'demo'
export const IS_LIVE = APP_MODE === 'live'

/** Footer note for tables and lists: demo data is labelled as sample data, live data is not. */
export const SAMPLE_NOTE = IS_LIVE ? '' : ' · namuna ma’lumotlar'
export const resultsLabel = (n: number) => `${n} ta natija${SAMPLE_NOTE}`
