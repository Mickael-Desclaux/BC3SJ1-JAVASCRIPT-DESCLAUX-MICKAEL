const {
	addDays,
	format,
	isAfter,
	isValid,
	parse,
	startOfToday,
} = require("date-fns");
const db = require("./database");

const MAX_LOAN_DAYS = 30;
const DATE_FORMAT = "yyyy-MM-dd";
const PAGE_SIZE = 10;

class LoanError extends Error {
	constructor(status, message) {
		super(message);
		this.name = "LoanError";
		this.status = status;
	}
}

// Renvoie la date (minuit local) ou null. Le re-formatage rejette les formes
// que parse() tolère, comme "2026-2-3".
function parseDate(value) {
	if (typeof value !== "string") return null;
	const date = parse(value, DATE_FORMAT, new Date());
	return isValid(date) && format(date, DATE_FORMAT) === value ? date : null;
}

function validateBookId(bookId) {
	if (!Number.isInteger(bookId) || bookId <= 0) {
		throw new LoanError(400, "bookId doit être un entier positif");
	}
}

function validateDueDate(dueDate) {
	const due = parseDate(dueDate);
	if (!due) {
		throw new LoanError(
			400,
			"dueDate doit être une date valide au format YYYY-MM-DD",
		);
	}
	const today = startOfToday();

	if (!isAfter(due, today)) {
		throw new LoanError(
			400,
			"La date de retour prévue doit être postérieure à aujourd'hui",
		);
	}
	if (isAfter(due, addDays(today, MAX_LOAN_DAYS))) {
		throw new LoanError(400, `Un emprunt est limité à ${MAX_LOAN_DAYS} jours`);
	}
}

async function createLoan({ userId, bookId, dueDate }) {
	validateBookId(bookId);
	validateDueDate(dueDate);

	const conn = db.promise();
	// format() travaille en heure locale, contrairement à toISOString() (UTC)
	const loanDate = format(new Date(), DATE_FORMAT);

	const [books] = await conn.query("SELECT id FROM livres WHERE id = ?", [
		bookId,
	]);
	if (books.length === 0) {
		throw new LoanError(404, "Livre introuvable");
	}

	// UPDATE conditionnel : seul le premier de deux emprunts simultanés modifie la ligne
	const [update] = await conn.query(
		"UPDATE livres SET statut = 'emprunté' WHERE id = ? AND statut = 'disponible'",
		[bookId],
	);
	if (update.affectedRows === 0) {
		throw new LoanError(409, "Livre déjà emprunté");
	}

	try {
		const [insert] = await conn.query(
			"INSERT INTO emprunts (id_utilisateur, id_livre, date_emprunt, date_retour_prevue) VALUES (?, ?, ?, ?)",
			[userId, bookId, loanDate, dueDate],
		);
		return {
			id_emprunt: insert.insertId,
			id_livre: bookId,
			id_utilisateur: userId,
			date_emprunt: loanDate,
			date_retour_prevue: dueDate,
		};
	} catch (err) {
		// Pas de transaction (connexion partagée) : on remet le livre disponible à la main
		await conn.query("UPDATE livres SET statut = 'disponible' WHERE id = ?", [
			bookId,
		]);
		throw err;
	}
}

async function returnLoan({ userId, loanId }) {
	if (!Number.isInteger(loanId) || loanId <= 0) {
		throw new LoanError(
			400,
			"L'identifiant d'emprunt doit être un entier positif",
		);
	}

	const conn = db.promise();
	const returnDate = format(new Date(), DATE_FORMAT);

	// UPDATE conditionnel : un emprunt d'un autre utilisateur ou déjà rendu n'est pas modifié,
	// et seul le premier de deux retours simultanés passe
	const [update] = await conn.query(
		"UPDATE emprunts SET date_retour_effective = ? WHERE id_emprunt = ? AND id_utilisateur = ? AND date_retour_effective IS NULL",
		[returnDate, loanId, userId],
	);
	if (update.affectedRows === 0) {
		const [existing] = await conn.query(
			"SELECT id_emprunt FROM emprunts WHERE id_emprunt = ? AND id_utilisateur = ?",
			[loanId, userId],
		);
		// 404 aussi pour l'emprunt d'un autre : on ne révèle pas qu'il existe
		if (existing.length === 0) {
			throw new LoanError(404, "Emprunt introuvable");
		}
		throw new LoanError(409, "Emprunt déjà rendu");
	}

	// DATE_FORMAT : mysql2 renverrait des objets Date, sérialisés en UTC (décalage d'un jour)
	const [rows] = await conn.query(
		`SELECT id_emprunt, id_livre, id_utilisateur,
			DATE_FORMAT(date_emprunt, '%Y-%m-%d') AS date_emprunt,
			DATE_FORMAT(date_retour_prevue, '%Y-%m-%d') AS date_retour_prevue,
			DATE_FORMAT(date_retour_effective, '%Y-%m-%d') AS date_retour_effective
		FROM emprunts WHERE id_emprunt = ?`,
		[loanId],
	);
	const loan = rows[0];

	await conn.query("UPDATE livres SET statut = 'disponible' WHERE id = ?", [
		loan.id_livre,
	]);

	return loan;
}

// En retard : pas encore rendu et emprunté depuis plus de MAX_LOAN_DAYS jours
// (on ne regarde pas date_retour_prevue, qui peut être plus courte)
function isOverdue(row, today) {
	if (row.date_retour_effective) return false;
	const loanDate = parse(row.date_emprunt, DATE_FORMAT, new Date());
	return isAfter(today, addDays(loanDate, MAX_LOAN_DAYS));
}

async function listLoans({ userId, page = 1 }) {
	if (!Number.isInteger(page) || page < 1) {
		throw new LoanError(400, "page doit être un entier supérieur ou égal à 1");
	}

	const conn = db.promise();

	const [[{ total }]] = await conn.query(
		"SELECT COUNT(*) AS total FROM emprunts WHERE id_utilisateur = ?",
		[userId],
	);

	// Emprunts en cours d'abord, puis du plus récent au plus ancien
	const [rows] = await conn.query(
		`SELECT e.id_emprunt,
			DATE_FORMAT(e.date_emprunt, '%Y-%m-%d') AS date_emprunt,
			DATE_FORMAT(e.date_retour_prevue, '%Y-%m-%d') AS date_retour_prevue,
			DATE_FORMAT(e.date_retour_effective, '%Y-%m-%d') AS date_retour_effective,
			l.id AS livre_id, l.titre AS livre_titre, l.auteur AS livre_auteur,
			l.photo_url AS livre_photo_url
		FROM emprunts e
		JOIN livres l ON l.id = e.id_livre
		WHERE e.id_utilisateur = ?
		ORDER BY e.date_retour_effective IS NULL DESC, e.date_emprunt DESC, e.id_emprunt DESC
		LIMIT ? OFFSET ?`,
		[userId, PAGE_SIZE, (page - 1) * PAGE_SIZE],
	);

	const today = startOfToday();

	// Retards sur tous les emprunts, pas seulement la page affichée. La date du jour
	// vient de Node (comme en_retard) : CURDATE() dépendrait du fuseau de MySQL
	// date_emprunt < aujourd'hui - 30 jours  <=>  aujourd'hui > date_emprunt + 30 jours (cf. isOverdue)
	const [overdue] = await conn.query(
		`SELECT e.id_emprunt, l.titre,
			DATE_FORMAT(e.date_emprunt, '%Y-%m-%d') AS date_emprunt
		FROM emprunts e
		JOIN livres l ON l.id = e.id_livre
		WHERE e.id_utilisateur = ?
			AND e.date_retour_effective IS NULL
			AND e.date_emprunt < ?
		ORDER BY e.date_emprunt ASC, e.id_emprunt ASC`,
		[userId, format(addDays(today, -MAX_LOAN_DAYS), DATE_FORMAT)],
	);

	const data = rows.map((row) => ({
		id_emprunt: row.id_emprunt,
		date_emprunt: row.date_emprunt,
		date_retour_prevue: row.date_retour_prevue,
		date_retour_effective: row.date_retour_effective,
		en_retard: isOverdue(row, today),
		livre: {
			id: row.livre_id,
			titre: row.livre_titre,
			auteur: row.livre_auteur,
			photo_url: row.livre_photo_url,
		},
	}));

	return {
		data,
		pagination: {
			page,
			pageSize: PAGE_SIZE,
			total,
			totalPages: Math.ceil(total / PAGE_SIZE),
		},
		overdue,
	};
}

module.exports = {
	createLoan,
	returnLoan,
	listLoans,
	LoanError,
	MAX_LOAN_DAYS,
	PAGE_SIZE,
};
