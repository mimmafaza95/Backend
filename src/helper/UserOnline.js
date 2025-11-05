class OnlineUsers {
    static listUser = []

    static getListUser() {
        return this.listUser
    }

    static removeUSer(id) {
        this.listUser = this.listUser.filter(val => val.id != id)
        return { success: true }
    }

    static addUsers(value) {
        if (!this.listUser.find(val => val.id == value.id)) {
            this.listUser.push(value)
        }
        return { success: true }
    }
  
    static checkInactiveUsers() {
        const now = new Date().getTime(); // Ambil waktu sekarang
        const timeout = 10 * 60 * 1000; // 5 menit dalam milidetik
        for (let i = 0; i < this.listUser.length; i++) {
            console.log(now - this.listUser[i].time , timeout)
            if (now - this.listUser[i].time > timeout) {
                this.removeUSer(this.listUser[i].id)
            }
        }
    }
}


export default OnlineUsers;