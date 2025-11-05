import UserPermissions from "../../models/UserPermissions.js";
import Users from "../../models/Users.js";
import bcrypt from "bcryptjs";
import Vendor from "../../models/Vendor.js";
import CompanyInformation from "../../models/CompanyInformation.js";

export const updateProfile = async (req, res) => {
    const { name, email, whatsappNo } = req.body;

    try {
        const user = await Users.findByPk(req.userId);

        if (!user) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        user.name = name;
        user.email = email;

        await UserPermissions.update({ whatsappNo }, {
            where: {
                userId: req.userId,
            }
        })
        await user.save();
        res.status(200).json({ success: true, message: "Profile berhasil di ubah", data: user });
    } catch (error) {
        console.error("Error updating profile:", error);
        res.status(500).json({ success: false, message: error.message });
    }
}



export const updatePassword = async (req, res) => {
    try {
        const { oldPassword, newPassword, confirmPassword } = req.body
        const salt = await bcrypt.genSalt()
        let validate = []
        Object.keys(req.body).forEach(item => {
            if (!req.body[item]) {
                validate.push({
                    message: `${item} required`,
                    path: item
                })
            }
        })

        const cekUser = await Users.findOne({
            where: {
                id: req.userId
            },
            raw: true,
            nest: true
        })

        if (validate.length > 0) {
            return res.json({
                success: false,
                message: "SequelizeValidationError",
                error: validate
            })
        }

        const compare = await bcrypt.compare(oldPassword, cekUser.password)
        if (!compare) {
            validate.push({
                message: `Password salah`,
                path: 'oldPassword'
            })
        }

        if (newPassword !== confirmPassword) {
            validate.push({
                message: `Password tidak sama`,
                path: 'newPassword'
            })
        }

        if (validate.length > 0) {
            return res.json({
                success: false,
                message: "SequelizeValidationError",
                error: validate
            })
        }

        await Users.update({
            password: await bcrypt.hash(newPassword, salt)
        }, {
            where: {
                id: req.userId
            }
        })

        return res.json({
            success: true,
            message: "Password berhasil di ubah"
        })

    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        if (error['name'] === 'SequelizeValidationError') {
            return res.status(400).json({
                success: false,
                message: error['name'],
                error: error.errors.map(item => {
                    return {
                        message: item.message,
                        path: item.path
                    }
                })
            })
        } else {
            return res.status(400).json({
                success: false,
                message: error.toString(),
            })
        }
    }
}   


export const getBufferLogo = async (req, res) => {
    try {
        const getUser = await Users.findByPk(req.userId)
        // return res.json(getUser)
        const vendor = await CompanyInformation.findOne({
            where : {
                userId : getUser.userId
            }
        })
        // const getImage = await getFileBufferFromFirebase(vendor.vendorLogo) 
        const defaultImageUrl = vendor.vendorLogo ?? `${process.env.HOST_FRONTEND}/img/wiku.png`;
        const response = await fetch(defaultImageUrl);
        if (!response.ok) {
            throw new Error('Failed to fetch default image');
        }
        const arrayBuffer = await response.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        const base64Image = buffer.toString('base64');
        const dataUrl = `data:image/png;base64,${base64Image}`;
        return res.json({
            success: true,
            data: dataUrl
        })
    } catch (error) {
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}