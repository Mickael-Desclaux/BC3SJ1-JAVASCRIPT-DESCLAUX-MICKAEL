const mockQuery = jest.fn();

jest.mock("../services/database", () => ({
	promise: () => ({ query: mockQuery }),
}));

const { returnLoan, LoanError } = require("../services/loan-service");

// Aujourd'hui = 2026-12-02 (midi local, pour éviter les effets de bord de minuit)
const TODAY = new Date(2026, 11, 2, 12, 0, 0);

const validInput = { userId: 2, loanId: 7 };

function loanRow(overrides = {}) {
	return {
		id_emprunt: 7,
		id_livre: 4,
		id_utilisateur: 2,
		date_emprunt: "2026-11-20",
		date_retour_prevue: "2026-12-10",
		date_retour_effective: "2026-12-02",
		...overrides,
	};
}

// Succès : UPDATE emprunts, SELECT emprunt, UPDATE livres
function mockSuccess(row = loanRow()) {
	mockQuery
		.mockResolvedValueOnce([{ affectedRows: 1 }])
		.mockResolvedValueOnce([[row]])
		.mockResolvedValueOnce([{ affectedRows: 1 }]);
}

// Échec : UPDATE emprunts sans effet, puis SELECT de diagnostic
function mockNotUpdated(existing) {
	mockQuery
		.mockResolvedValueOnce([{ affectedRows: 0 }])
		.mockResolvedValueOnce([existing]);
}

async function expectLoanError(input, status) {
	const promise = returnLoan(input);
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

describe("returnLoan - validation", () => {
	test.each([
		["NaN (id non numérique)", NaN],
		["zéro", 0],
		["négatif", -3],
		["décimal", 1.5],
		["absent", undefined],
	])("refuse un identifiant invalide (%s) avec 400", async (_, loanId) => {
		await expectLoanError({ ...validInput, loanId }, 400);
		expect(mockQuery).not.toHaveBeenCalled();
	});
});

describe("returnLoan - erreurs", () => {
	test("renvoie 404 si l'emprunt n'existe pas ou appartient à un autre", async () => {
		mockNotUpdated([]);
		await expectLoanError(validInput, 404);

		const [sql, params] = mockQuery.mock.calls[1];
		expect(sql).toMatch(/WHERE id_emprunt = \? AND id_utilisateur = \?/);
		expect(params).toEqual([7, 2]);
	});

	test("renvoie 409 si l'emprunt est déjà rendu", async () => {
		mockNotUpdated([{ id_emprunt: 7 }]);
		await expectLoanError(validInput, 409);
	});

	test("ne touche pas au statut du livre en cas d'erreur", async () => {
		mockNotUpdated([]);
		await expect(returnLoan(validInput)).rejects.toThrow();
		expect(mockQuery).toHaveBeenCalledTimes(2);
		for (const [sql] of mockQuery.mock.calls) {
			expect(sql).not.toMatch(/UPDATE livres/);
		}
	});
});

describe("returnLoan - succès", () => {
	test("enregistre le retour à la date du jour, pour l'emprunteur seulement", async () => {
		mockSuccess();
		await returnLoan(validInput);

		const [sql, params] = mockQuery.mock.calls[0];
		expect(sql).toMatch(/UPDATE emprunts SET date_retour_effective = \?/);
		expect(sql).toMatch(
			/id_utilisateur = \? AND date_retour_effective IS NULL/,
		);
		expect(params).toEqual(["2026-12-02", 7, 2]);
	});

	test("remet le livre disponible et renvoie l'emprunt mis à jour", async () => {
		mockSuccess();
		const loan = await returnLoan(validInput);

		expect(loan).toEqual(loanRow());
		const [sql, params] = mockQuery.mock.calls[2];
		expect(sql).toMatch(
			/UPDATE livres SET statut = 'disponible' WHERE id = \?/,
		);
		expect(params).toEqual([4]);
	});

	test("accepte un retour en retard", async () => {
		const lateRow = loanRow({
			date_emprunt: "2026-10-01",
			date_retour_prevue: "2026-10-31",
		});
		mockSuccess(lateRow);
		await expect(returnLoan(validInput)).resolves.toEqual(lateRow);
	});
});
