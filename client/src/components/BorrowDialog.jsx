import { useEffect, useRef, useState } from 'react'
import PropTypes from 'prop-types'
import { addDays, format, startOfToday } from 'date-fns'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faBookOpen } from '@fortawesome/free-solid-svg-icons'
import './../styles/loan.css'

const base = import.meta.env.VITE_BASE_URL || '/'
const MAX_LOAN_DAYS = 30
const DATE_FORMAT = 'yyyy-MM-dd'

const BorrowDialog = ({ book, onClose, onBorrowed, onConflict }) => {
    const dialogRef = useRef(null)
    const today = startOfToday()
    const minDate = format(addDays(today, 1), DATE_FORMAT)
    const maxDate = format(addDays(today, MAX_LOAN_DAYS), DATE_FORMAT)

    const [dueDate, setDueDate] = useState(maxDate)
    const [error, setError] = useState('')
    const [submitting, setSubmitting] = useState(false)

    useEffect(() => {
        dialogRef.current.showModal()
    }, [])

    const handleSubmit = async (e) => {
        e.preventDefault()
        setError('')
        setSubmitting(true)
        try {
            const response = await fetch(base + 'api/loans', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ bookId: book.id, dueDate }),
                credentials: 'include'
            })
            if (response.ok) {
                onBorrowed(await response.json())
                return
            }
            if (response.status === 401 || response.status === 403) {
                setError('Session expirée, veuillez vous reconnecter')
                return
            }
            const data = await response.json().catch(() => ({}))
            setError(data.message || 'Une erreur est survenue')
            if (response.status === 409) onConflict()
        } catch {
            setError('Impossible de contacter le serveur')
        } finally {
            setSubmitting(false)
        }
    }

    return (
        // onCancel : fermeture par la touche Échap
        <dialog ref={dialogRef} className="borrow-dialog" onCancel={onClose}>
            <form onSubmit={handleSubmit}>
                <h3>Emprunter « {book.titre} »</h3>
                <label htmlFor="dueDate">Date de retour prévue (30 jours maximum) :</label>
                <input
                    type="date"
                    id="dueDate"
                    value={dueDate}
                    min={minDate}
                    max={maxDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    required
                />
                {error && <p className="error-message">{error}</p>}
                <div className="borrow-dialog-actions">
                    <button type="button" className="loan-btn loan-btn-secondary" onClick={onClose} disabled={submitting}>
                        Annuler
                    </button>
                    <button type="submit" className="loan-btn" disabled={submitting}>
                        <FontAwesomeIcon icon={faBookOpen} />
                        {submitting ? 'Emprunt…' : 'Confirmer'}
                    </button>
                </div>
            </form>
        </dialog>
    )
}

BorrowDialog.propTypes = {
    book: PropTypes.shape({
        id: PropTypes.number.isRequired,
        titre: PropTypes.string.isRequired
    }).isRequired,
    onClose: PropTypes.func.isRequired,
    onBorrowed: PropTypes.func.isRequired,
    onConflict: PropTypes.func.isRequired
}

export default BorrowDialog
