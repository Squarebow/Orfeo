// The one place Vite's worker syntax may appear for Fix timing (as
// practice/handPrescanWorkerCtor.ts): finderClient.ts stays plain TypeScript.
import FixWorker from './fixTiming.worker?worker&inline'

export default FixWorker
