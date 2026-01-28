import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';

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
                    q => new BullMQAdapter(q)
                )
            );
        }
    }
};

export const getAllQueues = () =>
    Array.from(queueRegistry.values());