import { ExpressAdapter } from '@bull-board/express';
import { createBullBoard } from '@bull-board/api';
import { BullAdapter } from '@bull-board/api/bullAdapter.js';

const serverAdapter = new ExpressAdapter();
serverAdapter.setBasePath('/admin/queues');

/**
 * createBullBoard hanya dipanggil 1x
 * queues awal dikosongkan karena queue dibuat secara dynamic
 */
const { setQueues } = createBullBoard({
    queues: [],
    serverAdapter,
});

export {
    serverAdapter,
    setQueues
};
