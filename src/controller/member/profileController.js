import * as Sentry from "@sentry/node"
import Users from "../../models/Users.js"
import Member from "../../models/Member.js"

export const getProfile = async (req, res) => {
    try {
        const getUser = await Users.findOne({
            attributes : ['name','email','imageProfile','role','id'],
            where : {
                id : req.userId
            },
            include : {
                model : Member,
                attributes : ['id','customerCode','username','password','whatsappNo','useRadius','price','memberType']
            }
        })

        return res.json({
            success: true,
            data : getUser
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}