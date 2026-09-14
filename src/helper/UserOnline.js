import Users from "../models/Users.js";
import { Op } from "sequelize";

class OnlineUsers {
  static listUser = [];

  static async getListUser(companyId = null) {
    const ids = this.listUser
      .map((item) => Number(item.id))
      .filter((item) => !isNaN(item));

    let whereCondition = {
      id: {
        [Op.in]: ids.length > 0 ? ids : [],
      },
    };

    if (companyId) {
      // Filter agar hanya mengembalikan user dalam company yang sama
      // User di company tersebut adalah root vendor sendiri (id = companyId)
      // atau staff (userId = companyId)
      whereCondition[Op.or] = [{ id: companyId }, { userId: companyId }];
    }

    const useOnline = await Users.findAndCountAll({
      where: whereCondition,
    });

    // Tempelkan platform per user (bisa lebih dari satu: web & android)
    const rows = useOnline.rows.map((row) => {
      const plain = typeof row.toJSON === "function" ? row.toJSON() : { ...row };
      const platforms = [
        ...new Set(
          this.listUser
            .filter((item) => Number(item.id) === Number(plain.id))
            .map((item) => item.platform)
            .filter(Boolean),
        ),
      ];
      return { ...plain, platforms };
    });

    return { count: useOnline.count, rows };
  }

  // Cek apakah user masih punya socket aktif (mis. login di web & APK sekaligus)
  static hasActiveSocket(userId) {
    return this.listUser.some((item) => Number(item.id) === Number(userId));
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
    // Satu user bisa punya banyak socket (tab/device berbeda).
    const existingIndex = this.listUser.findIndex(
      (val) => val.id === userData.id && val.socketId === userData.socketId,
    );

    if (existingIndex === -1) {
      this.listUser.push({
        id: userData.id,
        socketId: userData.socketId,
        platform: userData.platform || null,
        time: new Date().getTime(),
      });
    } else {
      this.listUser[existingIndex].time = new Date().getTime();
      this.listUser[existingIndex].platform =
        userData.platform || this.listUser[existingIndex].platform;
    }
    return { success: true };
  }
}

export default OnlineUsers;
