import StatusTask from "../../models/StatusTask.js";
import TaskGroup from "../../models/TaskGroup.js";
import TaskManagement from "../../models/TaskManagement.js";
import Vendor from "../../models/Vendor.js";
import { Op } from "sequelize";
import Sentry from "@sentry/node";

const PINNED_NAMES = ["Pending", "Selesai"];

// Status milik akun sendiri (custom) atau status sistem (userId null).
const ownScope = (userId) => ({
  [Op.or]: [{ userId: null }, { userId }],
});

const isPinnedName = (name) => PINNED_NAMES.includes(name);

const groupOwnedBy = async (groupId, userId) => {
  const count = await TaskGroup.count({
    where: { id: groupId },
    include: [{ model: Vendor, where: { userId }, required: true }],
  });
  return count > 0;
};

const maxSortOrder = async (where) => {
  const max = await StatusTask.max("sortOrder", { where });
  return (max || 0) + 1;
};

const ensureDefaultStatuses = async () => {
  const defaults = [
    { name: "Pending", color: "#F59E0B", sortOrder: 0 },
    { name: "Selesai", color: "#10B981", sortOrder: 9999 },
  ];
  for (const d of defaults) {
    const exists = await StatusTask.findOne({
      where: { name: d.name, taskGroupId: null, userId: null },
    });
    if (!exists) {
      await StatusTask.create({
        name: d.name,
        color: d.color,
        sortOrder: d.sortOrder,
        taskGroupId: null,
        statusGlobalId: null,
        hidden: false,
        userId: null,
      });
    }
  }
};

export const statusTaskList = async (req, res) => {
  try {
    await ensureDefaultStatuses();
    const groupId = req.query.groupId ? Number(req.query.groupId) : null;
    const order = [["sortOrder", "ASC"], ["id", "ASC"]];

    if (!groupId || !(await groupOwnedBy(groupId, req.userId))) {
      const globals = await StatusTask.findAll({
        where: { taskGroupId: null, ...ownScope(req.userId) },
        order,
      });
      return res.status(200).json({ success: true, data: globals });
    }

    const globals = await StatusTask.findAll({
      where: { taskGroupId: null, ...ownScope(req.userId) },
      order,
    });
    const groupRows = await StatusTask.findAll({
      where: { taskGroupId: groupId },
      order,
    });

    const hiddenRows = groupRows.filter((r) => r.hidden && r.statusGlobalId);
    const hiddenGlobalIds = new Set(hiddenRows.map((r) => r.statusGlobalId));
    const copyByGlobal = {};
    groupRows
      .filter((r) => !r.hidden && r.statusGlobalId)
      .forEach((r) => {
        copyByGlobal[r.statusGlobalId] = r;
      });

    // Daftar aktif grup: status bawaan (Pending/Proses/Selesai) yang tidak
    // disembunyikan + status khusus grup. Status global custom TIDAK ikut
    // otomatis — hanya tersedia sebagai template (salin/kustomisasi).
    const data = [
      ...globals.filter((g) => g.userId == null && !hiddenGlobalIds.has(g.id)),
      ...groupRows.filter((r) => !r.hidden),
    ];

    // Template = status global custom (bukan bawaan, bukan Pending/Selesai).
    // Bawaan (Proses dst) sudah tampil langsung di daftar grup bila tidak disembunyikan.
    const templates = globals
      .filter((g) => g.userId != null && !isPinnedName(g.name))
      .map((g) => ({
        id: g.id,
        name: g.name,
        color: g.color,
        sortOrder: g.sortOrder,
        userId: g.userId,
        taskGroupId: null,
        copied: !!copyByGlobal[g.id],
        hiddenInGroup: hiddenGlobalIds.has(g.id),
      }));

    return res.status(200).json({
      success: true,
      data,
      hidden: hiddenRows,
      templates,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const statusTaskCreate = async (req, res) => {
  let validateData = [];
  try {
    const { name, color, taskGroupId = null, statusGlobalId = null, hidden = false } = req.body;

    if (taskGroupId && !(await groupOwnedBy(taskGroupId, req.userId))) {
      return res.json({ success: false, message: "Grup tugas tidak ditemukan" });
    }

    if (statusGlobalId) {
      const global = await StatusTask.findOne({
        where: { id: statusGlobalId, taskGroupId: null, ...ownScope(req.userId) },
      });
      if (!global) {
        return res.json({ success: false, message: "Status global tidak ditemukan" });
      }
      if (isPinnedName(global.name)) {
        return res.json({
          success: false,
          message: "Pending dan Selesai bersifat mutlak, tidak bisa disalin/diubah",
        });
      }
      if (!taskGroupId) {
        return res.json({ success: false, message: "Grup tujuan wajib dipilih" });
      }

      if (hidden) {
        const [marker] = await StatusTask.findOrCreate({
          where: { taskGroupId, statusGlobalId: global.id, hidden: true },
          defaults: {
            name: global.name,
            color: global.color,
            sortOrder: 0,
            userId: req.userId,
          },
        });
        return res.status(200).json({
          success: true,
          message: `Status "${global.name}" disembunyikan di grup ini`,
          data: marker,
        });
      }

      const already = await StatusTask.findOne({
        where: { taskGroupId, statusGlobalId: global.id, hidden: false },
      });
      if (already) {
        return res.json({ success: false, message: "Status sudah ada di grup ini" });
      }

      const created = await StatusTask.create({
        name: name || global.name,
        color: color || global.color,
        taskGroupId,
        statusGlobalId: global.id,
        hidden: false,
        sortOrder: await maxSortOrder({ taskGroupId, hidden: false, ...ownScope(req.userId) }),
        userId: req.userId,
      });
      return res.status(200).json({
        success: true,
        message: `Status "${created.name}" disalin ke grup`,
        data: created,
      });
    }

    const scope = taskGroupId || null;
    const duplicate = await StatusTask.findOne({
      where: { name, taskGroupId: scope, hidden: false, ...ownScope(req.userId) },
    });
    if (duplicate) {
      return res.json({
        success: false,
        message: "Nama status sudah dipakai pada cakupan ini",
      });
    }

    const status = await StatusTask.create({
      name,
      color,
      taskGroupId: scope,
      hidden: false,
      sortOrder: await maxSortOrder({ taskGroupId: scope, hidden: false, ...ownScope(req.userId) }),
      userId: req.userId,
    });
    res.status(200).json({ success: true, message: "Status berhasil dibuat", data: status });
  } catch (error) {
    Sentry.captureException(error?.["response"] ? JSON.stringify(error.response.data) : error);
    if (error["name"] === "SequelizeValidationError") {
      validateData = validateData.concat(
        error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      );
    }
    if (validateData.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Validasi gagal",
        error: validateData,
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const statusTaskUpdate = async (req, res) => {
  let validateData = [];
  try {
    const { params } = req.body;
    const rows = await StatusTask.findAll({
      where: { id: params.map((item) => item.id) },
    });
    const rowMap = {};
    rows.forEach((row) => {
      rowMap[row.id] = row;
    });

    for (const item of params) {
      const row = rowMap[item.id];
      if (!row || row.hidden) continue;
      const isOwn = row.userId === req.userId;
      const isSystem = row.userId == null;
      if (!isOwn && !isSystem) continue;

      const payload = {};
      if (typeof item.sortOrder === "number") payload.sortOrder = item.sortOrder;
      if (isOwn) {
        if (item.name != null && !isPinnedName(row.name)) payload.name = item.name;
        if (item.color != null && !isPinnedName(row.name)) payload.color = item.color;
      }
      if (Object.keys(payload).length > 0) {
        await StatusTask.update(payload, { where: { id: row.id } });
      }
    }
    res.status(200).json({ success: true, message: "Status berhasil diubah" });
  } catch (error) {
    Sentry.captureException(error?.["response"] ? JSON.stringify(error.response.data) : error);
    if (error["name"] === "SequelizeValidationError") {
      validateData = validateData.concat(
        error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      );
    }
    if (validateData.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Validasi gagal",
        error: validateData,
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const statusTaskDelete = async (req, res) => {
  try {
    const deleted = await StatusTask.findOne({
      where: { id: req.params.id, userId: req.userId },
    });
    if (deleted) {
      await StatusTask.destroy({ where: { id: deleted.id, userId: req.userId } });

      // Hapus status hasil salinan/kustomisasi di grup → pulihkan status default-nya.
      if (!deleted.hidden && deleted.statusGlobalId && deleted.taskGroupId) {
        await StatusTask.destroy({
          where: {
            taskGroupId: deleted.taskGroupId,
            statusGlobalId: deleted.statusGlobalId,
            hidden: true,
          },
        });
      }

      const pending = await StatusTask.findOne({
        where: { name: "Pending", userId: null, taskGroupId: null },
      });
      if (pending) {
        await TaskManagement.update(
          { statusTaskId: pending.id },
          { where: { statusTaskId: deleted.id } },
        );
      }
    }

    const getPending = await StatusTask.findOne({ where: { name: "Pending" } });
    if (getPending) {
      await TaskManagement.update({ statusTaskId: getPending.id }, { where: { statusTaskId: null } });
    }
    res.status(200).json({ success: true, message: "Status berhasil dihapus" });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
