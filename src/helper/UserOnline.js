import Users from "../models/Users.js";
import { Op } from "sequelize";

class OnlineUsers {
  static listUser = [];

  static async getListUser(companyId = null) {
    let whereCondition = {
      id: {
        [Op.in]:
          this.listUser.length > 0
            ? this.listUser
                .map((item) => Number(item.id))
                .filter((item) => !isNaN(item))
            : [],
      },
    };

    if (companyId) {
      // Filter agar hanya mengembalikan user dalam company yang sama
      // User di company tersebut adalah root vendor sendiri (id = companyId)
      // atau staff (userId = companyId)
      whereCondition[Op.or] = [
        { id: companyId },
        { userId: companyId }
      ];
    }

    let useOnline = await Users.findAndCountAll({
      where: whereCondition,
    });
    return useOnline;
  }

  static async updateOnline(userId) {
    await Users.update(
      {
        isOnline: true,
        lastOnline: new Date(),
      },
      {
        where: {
          id: userId,
        },
      },
    );
    return { success: true };
  }

  static async updateOffline(userId) {
    await Users.update(
      {
        isOnline: false,
        lastOnline: new Date(),
      },
      {
        where: {
          id: userId,
        },
      },
    );
    return { success: true };
  }

  static removeUser(socketId) {
    this.listUser = this.listUser.filter((val) => val.socketId !== socketId);
    return { success: true };
  }

  static addUsers(userData) {
    // Hapus mapping socket lama jika ada (jika user yang sama login dari tab/device berbeda)
    // Tergantung kebijakan: apakah satu user boleh punya banyak socket?
    // Untuk sederhana, kita biarkan saja atau update jika ID sama.
    const existingIndex = this.listUser.findIndex(
      (val) => val.id === userData.id && val.socketId === userData.socketId,
    );

    if (existingIndex === -1) {
      this.listUser.push({
        id: userData.id,
        socketId: userData.socketId,
        time: new Date().getTime(),
      });
    } else {
      this.listUser[existingIndex].time = new Date().getTime();
    }
    return { success: true };
  }
}

export default OnlineUsers;
