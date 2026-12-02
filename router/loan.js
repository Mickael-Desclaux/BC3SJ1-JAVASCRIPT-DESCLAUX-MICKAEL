const express = require("express");
const router = express.Router();
const { authenticateToken } = require("./../middlewares/auth");
const {
	createLoan,
	returnLoan,
	LoanError,
} = require("./../services/loan-service");

function sendError(res, err) {
	if (err instanceof LoanError) {
		return res.status(err.status).json({ message: err.message });
	}
	console.error(err);
	res.status(500).json({ message: "Erreur serveur" });
}

router

	.post("/", authenticateToken, async (req, res) => {
		const { bookId, dueDate } = req.body;
		try {
			const loan = await createLoan({ userId: req.user.id, bookId, dueDate });
			res.status(201).json(loan);
		} catch (err) {
			sendError(res, err);
		}
	})

	.post("/:id/return", authenticateToken, async (req, res) => {
		try {
			const loan = await returnLoan({
				userId: req.user.id,
				loanId: Number(req.params.id),
			});
			res.json(loan);
		} catch (err) {
			sendError(res, err);
		}
	});

module.exports = router;
