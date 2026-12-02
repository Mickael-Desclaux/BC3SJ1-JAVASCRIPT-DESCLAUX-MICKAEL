const express = require("express");
const router = express.Router();
const { authenticateToken } = require("./../middlewares/auth");
const {
	createLoan,
	returnLoan,
	listLoans,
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

	.get("/", authenticateToken, async (req, res) => {
		try {
			// Sans ?page : page 1. "abc" ou "" donnent NaN ou 0, refusés par le service
			const page = req.query.page === undefined ? 1 : Number(req.query.page);
			res.json(await listLoans({ userId: req.user.id, page }));
		} catch (err) {
			sendError(res, err);
		}
	})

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
