import AiInstruction from "../../models/AiInstruction.js";
import * as Sentry from "@sentry/node";

export const getAiInstructions = async (req, res) => {
  try {
    const instructions = await AiInstruction.findAll();

    return res.json({
      success: true,
      data: instructions,
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const createAiInstruction = async (req, res) => {
  try {
    const { name, instructions, isActive } = req.body;

    const newInstruction = await AiInstruction.create({
      name,
      instructions,
      isActive: isActive ?? true,
    });

    return res.json({
      success: true,
      message: "Instruksi AI berhasil dibuat",
      data: newInstruction,
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const updateAiInstruction = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, instructions, isActive } = req.body;

    await AiInstruction.update(
      {
        name,
        instructions,
        isActive,
      },
      {
        where: { id },
      },
    );

    return res.json({
      success: true,
      message: "Instruksi AI berhasil diperbarui",
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const deleteAiInstruction = async (req, res) => {
  try {
    const { id } = req.params;
    await AiInstruction.destroy({
      where: { id },
    });

    return res.json({
      success: true,
      message: "Instruksi AI berhasil dihapus",
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

// Internal endpoint to fetch the active instruction for wiku_agent_ai
export const getActiveInstructionInternal = async (req, res) => {
  try {
    const instruction = await AiInstruction.findOne({
      where: { isActive: true },
      order: [["updatedAt", "DESC"]],
    });

    return res.json({
      success: true,
      data: instruction,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};
