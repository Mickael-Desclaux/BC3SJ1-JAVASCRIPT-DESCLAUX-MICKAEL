const mockQuery = jest.fn()

jest.mock('../services/database', () => ({
    promise: () => ({ query: mockQuery }),
}))

const { createLoan, LoanError } = require('../services/loan-service')

// Aujourd'hui = 2026-12-02 (midi local, pour éviter les effets de bord de minuit)
const TODAY = new Date(2026, 11, 2, 12, 0, 0)

const validInput = { userId: 2, bookId: 4, dueDate: '2026-12-20' }

// Simule les réponses successives de la base : SELECT, UPDATE, INSERT
function mockDb({ books = [{ id: 4 }], affectedRows = 1, insertId = 10, insertError } = {}) {
    mockQuery
        .mockResolvedValueOnce([books])
        .mockResolvedValueOnce([{ affectedRows }])
    if (insertError) {
        mockQuery
            .mockRejectedValueOnce(insertError)
            .mockResolvedValueOnce([{ affectedRows: 1 }])
    } else {
        mockQuery.mockResolvedValueOnce([{ insertId }])
    }
}

async function expectLoanError(input, status) {
    const promise = createLoan(input)
    await expect(promise).rejects.toBeInstanceOf(LoanError)
    await expect(promise).rejects.toMatchObject({ status })
}

beforeEach(() => {
    jest.useFakeTimers().setSystemTime(TODAY)
    mockQuery.mockReset()
})

afterEach(() => {
    jest.useRealTimers()
})

describe('createLoan - validation', () => {
    test.each([
        ['absent', undefined],
        ['mauvais format', '20/12/2026'],
        ['date inexistante', '2026-02-30'],
        ['sans zéros', '2026-12-3'],
        ['pas une chaîne', 20261220],
    ])('refuse une dueDate invalide (%s) avec 400', async (_, dueDate) => {
        await expectLoanError({ ...validInput, dueDate }, 400)
        expect(mockQuery).not.toHaveBeenCalled()
    })

    test.each([
        ['absent', undefined],
        ['chaîne', '4'],
        ['zéro', 0],
        ['négatif', -1],
        ['décimal', 1.5],
    ])('refuse un bookId invalide (%s) avec 400', async (_, bookId) => {
        await expectLoanError({ ...validInput, bookId }, 400)
        expect(mockQuery).not.toHaveBeenCalled()
    })

    test('refuse un retour prévu aujourd\'hui', async () => {
        await expectLoanError({ ...validInput, dueDate: '2026-12-02' }, 400)
    })

    test('refuse un retour prévu dans le passé', async () => {
        await expectLoanError({ ...validInput, dueDate: '2026-11-30' }, 400)
    })

    test('refuse un retour au-delà de 30 jours', async () => {
        await expectLoanError({ ...validInput, dueDate: '2027-01-02' }, 400)
        expect(mockQuery).not.toHaveBeenCalled()
    })

    test('accepte un retour à exactement 30 jours', async () => {
        mockDb()
        const loan = await createLoan({ ...validInput, dueDate: '2027-01-01' })
        expect(loan.date_retour_prevue).toBe('2027-01-01')
    })

    test('accepte un retour le lendemain', async () => {
        mockDb()
        const loan = await createLoan({ ...validInput, dueDate: '2026-12-03' })
        expect(loan.date_retour_prevue).toBe('2026-12-03')
    })
})

describe('createLoan - disponibilité', () => {
    test('renvoie 404 si le livre n\'existe pas', async () => {
        mockDb({ books: [] })
        await expectLoanError(validInput, 404)
        expect(mockQuery).toHaveBeenCalledTimes(1)
    })

    test('renvoie 409 si le livre est déjà emprunté', async () => {
        mockDb({ affectedRows: 0 })
        await expectLoanError(validInput, 409)
        expect(mockQuery).toHaveBeenCalledTimes(2)
    })

    test('ne passe le livre à emprunté que s\'il est disponible', async () => {
        mockDb()
        await createLoan(validInput)
        const [sql, params] = mockQuery.mock.calls[1]
        expect(sql).toMatch(/UPDATE livres SET statut = 'emprunté' WHERE id = \? AND statut = 'disponible'/)
        expect(params).toEqual([4])
    })
})

describe('createLoan - succès', () => {
    test('enregistre l\'emprunt et renvoie l\'emprunt créé', async () => {
        mockDb({ insertId: 42 })
        const loan = await createLoan(validInput)

        expect(loan).toEqual({
            id_emprunt: 42,
            id_livre: 4,
            id_utilisateur: 2,
            date_emprunt: '2026-12-02',
            date_retour_prevue: '2026-12-20',
        })
        const [sql, params] = mockQuery.mock.calls[2]
        expect(sql).toMatch(/INSERT INTO emprunts/)
        expect(params).toEqual([2, 4, '2026-12-02', '2026-12-20'])
    })
})

describe('createLoan - échec de l\'insertion', () => {
    test('remet le livre disponible et propage l\'erreur', async () => {
        const dbError = new Error('CHECK constraint violated')
        mockDb({ insertError: dbError })

        await expect(createLoan(validInput)).rejects.toBe(dbError)

        expect(mockQuery).toHaveBeenCalledTimes(4)
        const [sql, params] = mockQuery.mock.calls[3]
        expect(sql).toMatch(/UPDATE livres SET statut = 'disponible' WHERE id = \?/)
        expect(params).toEqual([4])
    })
})
