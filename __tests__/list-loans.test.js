const mockQuery = jest.fn();

jest.mock("../services/database", () => ({
	promise: () => ({ query: mockQuery }),
}));

const { listLoans, LoanError } = require("../services/loan-service");

// Aujourd'hui = 2026-12-02 (midi local, pour éviter les effets de bord de minuit)
const TODAY = new Date(2026, 11, 2, 12, 0, 0);

function dbRow(overrides = {}) {
	return {
		id_emprunt: 7,
		date_emprunt: "2026-11-20",
		date_retour_prevue: "2026-12-10",
		date_retour_effective: null,
		livre_id: 4,
		livre_titre: "PHP et MySql pour les Nuls",
		livre_auteur: "Janet VALADE",
		livre_photo_url: "https://example.com/php.jpg",
		...overrides,
	};
}

// COUNT, SELECT de la page, puis SELECT des retards
function mockDb({ total = 1, rows = [dbRow()], overdue = [] } = {}) {
	mockQuery
		.mockResolvedValueOnce([[{ total }]])
		.mockResolvedValueOnce([rows])
		.mockResolvedValueOnce([overdue]);
}

async function expectLoanError(input, status) {
	const promise = listLoans(input);
	await expect(promise).rejects.toBeInstanceOf(LoanError);
	await expect(promise).rejects.toMatchObject({ status });
}

beforeEach(() => {
	jest.useFakeTimers().setSystemTime(TODAY);
	mockQuery.mockReset();
});

afterEach(() => {
	jest.useRealTimers();
});

describe("listLoans - validation", () => {
	test.each([
		["NaN (page non numérique)", NaN],
		["zéro", 0],
		["négatif", -1],
		["décimal", 1.5],
	])("refuse une page invalide (%s) avec 400", async (_, page) => {
		await expectLoanError({ userId: 2, page }, 400);
		expect(mockQuery).not.toHaveBeenCalled();
	});
});

describe("listLoans - requêtes", () => {
	test("ne compte et ne liste que les emprunts de l'utilisateur", async () => {
		mockDb();
		await listLoans({ userId: 2 });

		const [countSql, countParams] = mockQuery.mock.calls[0];
		expect(countSql).toMatch(/COUNT\(\*\).*WHERE id_utilisateur = \?/);
		expect(countParams).toEqual([2]);

		const [sql] = mockQuery.mock.calls[1];
		expect(sql).toMatch(/JOIN livres l ON l\.id = e\.id_livre/);
		expect(sql).toMatch(/WHERE e\.id_utilisateur = \?/);
	});

	test("trie les emprunts en cours d'abord, puis du plus récent au plus ancien", async () => {
		mockDb();
		await listLoans({ userId: 2 });
		const [sql] = mockQuery.mock.calls[1];
		expect(sql).toMatch(
			/ORDER BY e\.date_retour_effective IS NULL DESC, e\.date_emprunt DESC/,
		);
	});

	test.each([
		[undefined, 0],
		[1, 0],
		[3, 20],
	])("page %s : LIMIT 10 OFFSET %s", async (page, offset) => {
		mockDb();
		await listLoans({ userId: 2, page });
		const [sql, params] = mockQuery.mock.calls[1];
		expect(sql).toMatch(/LIMIT \? OFFSET \?/);
		expect(params).toEqual([2, 10, offset]);
	});
});

describe("listLoans - réponse", () => {
	test("renvoie les emprunts avec le livre imbriqué et la pagination", async () => {
		mockDb({ total: 23 });
		const result = await listLoans({ userId: 2, page: 2 });

		expect(result).toEqual({
			data: [
				{
					id_emprunt: 7,
					date_emprunt: "2026-11-20",
					date_retour_prevue: "2026-12-10",
					date_retour_effective: null,
					en_retard: false,
					livre: {
						id: 4,
						titre: "PHP et MySql pour les Nuls",
						auteur: "Janet VALADE",
						photo_url: "https://example.com/php.jpg",
					},
				},
			],
			pagination: { page: 2, pageSize: 10, total: 23, totalPages: 3 },
			overdue: [],
		});
	});

	test("renvoie une liste vide sans emprunt", async () => {
		mockDb({ total: 0, rows: [] });
		await expect(listLoans({ userId: 2 })).resolves.toEqual({
			data: [],
			pagination: { page: 1, pageSize: 10, total: 0, totalPages: 0 },
			overdue: [],
		});
	});

	test("renvoie une page vide au-delà de la dernière page", async () => {
		mockDb({ total: 5, rows: [] });
		const result = await listLoans({ userId: 2, page: 4 });
		expect(result.data).toEqual([]);
		expect(result.pagination).toEqual({
			page: 4,
			pageSize: 10,
			total: 5,
			totalPages: 1,
		});
	});
});

describe("listLoans - en_retard", () => {
	test.each([
		["emprunté il y a 29 jours", false, { date_emprunt: "2026-11-03" }],
		["emprunté il y a 30 jours pile", false, { date_emprunt: "2026-11-02" }],
		["emprunté il y a 31 jours", true, { date_emprunt: "2026-11-01" }],
		[
			"date prévue dépassée mais moins de 30 jours",
			false,
			{ date_emprunt: "2026-11-20", date_retour_prevue: "2026-11-25" },
		],
		[
			"rendu après plus de 30 jours",
			false,
			{ date_emprunt: "2026-10-01", date_retour_effective: "2026-11-15" },
		],
	])("%s → en_retard = %s", async (_, expected, overrides) => {
		mockDb({ rows: [dbRow(overrides)] });
		const { data } = await listLoans({ userId: 2 });
		expect(data[0].en_retard).toBe(expected);
	});
});

describe("listLoans - overdue", () => {
	test("cherche les retards de l'utilisateur sur tous ses emprunts non rendus", async () => {
		mockDb();
		await listLoans({ userId: 2, page: 3 });

		const [sql, params] = mockQuery.mock.calls[2];
		expect(sql).toMatch(/WHERE e\.id_utilisateur = \?/);
		expect(sql).toMatch(/e\.date_retour_effective IS NULL/);
		expect(sql).toMatch(/e\.date_emprunt < \?/);
		expect(sql).toMatch(/ORDER BY e\.date_emprunt ASC/);
		expect(sql).not.toMatch(/LIMIT/);
		expect(sql).not.toMatch(/CURDATE/);
		// Aujourd'hui (2026-12-02) - 30 jours, calculé par Node et non par MySQL
		expect(params).toEqual([2, "2026-11-02"]);
	});

	test("renvoie les retards, indépendamment de la page", async () => {
		const overdue = [
			{ id_emprunt: 3, titre: "Livre A", date_emprunt: "2026-10-15" },
			{ id_emprunt: 5, titre: "Livre B", date_emprunt: "2026-10-28" },
		];
		mockDb({ total: 15, rows: [], overdue });
		const result = await listLoans({ userId: 2, page: 2 });
		expect(result.overdue).toEqual(overdue);
	});

	test("renvoie un tableau vide sans retard", async () => {
		mockDb();
		const result = await listLoans({ userId: 2 });
		expect(result.overdue).toEqual([]);
	});
});
