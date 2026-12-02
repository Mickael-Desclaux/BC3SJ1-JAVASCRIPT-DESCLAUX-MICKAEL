const express = require('express')
const router = express.Router()
const { authenticateToken } = require('./../middlewares/auth')
const { createLoan, LoanError } = require('./../services/loan-service')

router

.post('/', authenticateToken, async (req, res) => {
    const { bookId, dueDate } = req.body
    try {
        const loan = await createLoan({ userId: req.user.id, bookId, dueDate })
        res.status(201).json(loan)
    } catch (err) {
        if (err instanceof LoanError) {
            return res.status(err.status).json({ message: err.message })
        }
        console.error(err)
        res.status(500).json({ message: 'Erreur serveur' })
    }
})

module.exports = router
