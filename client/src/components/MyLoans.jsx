import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import PropTypes from 'prop-types'
import toast from 'react-hot-toast'
import { addDays, differenceInCalendarDays, format, parseISO, startOfToday } from 'date-fns'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faRotateLeft, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons'
import ReturnDialog from './ReturnDialog'
import './../styles/booklist.css'
import './../styles/loan.css'

const base = import.meta.env.VITE_BASE_URL || '/'
const MAX_LOAN_DAYS = 30

const formatDate = (isoDate) => format(parseISO(isoDate), 'dd/MM/yyyy')

const LoanStatus = ({ loan }) => {
    if (loan.date_retour_effective) {
        return <>Rendu le {formatDate(loan.date_retour_effective)}</>
    }
    if (loan.en_retard) {
        return (
            <span className="loan-overdue">
                <FontAwesomeIcon icon={faTriangleExclamation} />
                En retard
            </span>
        )
    }
    return <>En cours</>
}

LoanStatus.propTypes = {
    loan: PropTypes.shape({
        date_retour_effective: PropTypes.string,
        en_retard: PropTypes.bool.isRequired
    }).isRequired
}

const OverdueAlert = ({ overdue }) => {
    if (overdue.length === 0) return null
    const today = startOfToday()
    const count = overdue.length
    return (
        <div className="overdue-alert" role="alert">
            <p className="overdue-alert-title">
                <FontAwesomeIcon icon={faTriangleExclamation} />
                Vous avez {count} {count > 1 ? 'livres' : 'livre'} en retard
            </p>
            <p>
                Un emprunt est limité à {MAX_LOAN_DAYS} jours, merci de {count > 1 ? 'les' : 'le'} rendre au plus vite :
            </p>
            <ul>
                {overdue.map(loan => {
                    const limit = addDays(parseISO(loan.date_emprunt), MAX_LOAN_DAYS)
                    const daysLate = differenceInCalendarDays(today, limit)
                    return (
                        <li key={loan.id_emprunt}>
                            « {loan.titre} » : emprunté le {formatDate(loan.date_emprunt)}
                            {' '}({daysLate} {daysLate > 1 ? 'jours' : 'jour'} de retard)
                        </li>
                    )
                })}
            </ul>
        </div>
    )
}

OverdueAlert.propTypes = {
    overdue: PropTypes.arrayOf(PropTypes.shape({
        id_emprunt: PropTypes.number.isRequired,
        titre: PropTypes.string.isRequired,
        date_emprunt: PropTypes.string.isRequired
    })).isRequired
}

// Section « Mes livres empruntés » de la page profil
const MyLoans = () => {
    const navigate = useNavigate()
    const [searchParams, setSearchParams] = useSearchParams()
    const rawPage = searchParams.get('page')
    const [loans, setLoans] = useState(null)
    const [pagination, setPagination] = useState(null)
    const [overdue, setOverdue] = useState([])
    const [error, setError] = useState('')
    const [loanToReturn, setLoanToReturn] = useState(null)

    const goToPage = useCallback((page, options) => {
        setSearchParams(page > 1 ? { page: String(page) } : {}, options)
    }, [setSearchParams])

    const fetchLoans = useCallback(async () => {
        setError('')
        const query = rawPage === null ? '' : `?page=${encodeURIComponent(rawPage)}`
        try {
            const response = await fetch(`${base}api/loans${query}`, { credentials: 'include' })
            if (response.status === 401 || response.status === 403) {
                navigate('/login')
                return
            }
            if (response.status === 400) {
                // ?page=abc ou ?page=0 : retour à la première page
                goToPage(1, { replace: true })
                return
            }
            if (!response.ok) throw new Error(`HTTP ${response.status}`)

            const result = await response.json()
            const { page, totalPages } = result.pagination
            if (totalPages > 0 && page > totalPages) {
                goToPage(totalPages, { replace: true })
                return
            }
            setLoans(result.data)
            setPagination(result.pagination)
            setOverdue(result.overdue)
        } catch (err) {
            console.error('Erreur:', err)
            setError('Impossible de récupérer vos emprunts.')
        }
    }, [rawPage, navigate, goToPage])

    useEffect(() => {
        fetchLoans()
    }, [fetchLoans])

    const handleReturned = () => {
        toast.success(`« ${loanToReturn.livre.titre} » rendu, merci !`)
        setLoanToReturn(null)
        fetchLoans()
    }

    if (error) {
        return <section className="profile-section"><p className="error-message">{error}</p></section>
    }
    if (!loans) {
        return <section className="profile-section"><p>Chargement…</p></section>
    }

    return (
        <section className="profile-section">
            <h3>Mes livres empruntés</h3>
            <OverdueAlert overdue={overdue} />
            {loans.length === 0 ? (
                <p>
                    Vous n&apos;avez aucun emprunt. <Link to="/books">Voir la liste des livres</Link>
                </p>
            ) : (
                <div className="loans-table-wrapper">
                    <table className="loans-table">
                        <thead>
                            <tr>
                                <th scope="col">Livre</th>
                                <th scope="col">Emprunté le</th>
                                <th scope="col">Retour prévu</th>
                                <th scope="col">Statut</th>
                                <th scope="col"><span className="visually-hidden">Action</span></th>
                            </tr>
                        </thead>
                        <tbody>
                            {loans.map(loan => (
                                <tr key={loan.id_emprunt}>
                                    <td className="loan-book">
                                        <img className="loan-cover" src={loan.livre.photo_url} alt="" />
                                        <div>
                                            <Link to={`/book/${loan.livre.id}`}>{loan.livre.titre}</Link>
                                            <span className="loan-author">{loan.livre.auteur}</span>
                                        </div>
                                    </td>
                                    <td className="loan-date" data-label="Emprunté le">{formatDate(loan.date_emprunt)}</td>
                                    <td className="loan-date" data-label="Retour prévu">{formatDate(loan.date_retour_prevue)}</td>
                                    <td data-label="Statut"><LoanStatus loan={loan} /></td>
                                    <td className="loan-action">
                                        {!loan.date_retour_effective && (
                                            <button className="loan-btn" onClick={() => setLoanToReturn(loan)}>
                                                <FontAwesomeIcon icon={faRotateLeft} />
                                                Rendre
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {pagination.totalPages > 1 && (
                <nav className="pagination" aria-label="Pagination des emprunts">
                    <button
                        className="loan-btn"
                        onClick={() => goToPage(pagination.page - 1)}
                        disabled={pagination.page <= 1}
                    >
                        ‹ Précédent
                    </button>
                    <span>Page {pagination.page} sur {pagination.totalPages}</span>
                    <button
                        className="loan-btn"
                        onClick={() => goToPage(pagination.page + 1)}
                        disabled={pagination.page >= pagination.totalPages}
                    >
                        Suivant ›
                    </button>
                </nav>
            )}

            {loanToReturn && (
                <ReturnDialog
                    loan={loanToReturn}
                    onClose={() => setLoanToReturn(null)}
                    onReturned={handleReturned}
                    onConflict={fetchLoans}
                />
            )}
        </section>
    )
}

export default MyLoans
