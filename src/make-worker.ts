import source from './worker-source.js';

/** The Worker travels inside the extension file, so it needs no address of its own. */
export function makeWorker(): Worker {
  const url = URL.createObjectURL(new Blob([source], {type: 'text/javascript'}));
  try {
    return new Worker(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}
