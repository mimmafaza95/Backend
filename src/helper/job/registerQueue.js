import { createBullBoard } from '@bull-board/api';
import { BullAdapter } from '@bull-board/api/bullAdapter.js';

const queueRegistry = new Map();
let bullBoardSetQueues = null;

export const setBullBoardSetter = (fn) => {
    bullBoardSetQueues = fn;
};

export const registerQueue = (queue) => {   
    if (!queueRegistry.has(queue.name)) {
        queueRegistry.set(queue.name, queue);

        // 🔥 UPDATE BULL BOARD DI SINI
        if (bullBoardSetQueues) {
            bullBoardSetQueues(
                Array.from(queueRegistry.values()).map(
                    q => new BullAdapter(q)
                )
            );
        }
    }
};

export const getAllQueues = () =>
    Array.from(queueRegistry.values());