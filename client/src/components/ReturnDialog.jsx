import { useEffect, useRef, useState } from 'react'
import PropTypes from 'prop-types'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faRotateLeft } from '@fortawesome/free-solid-svg-icons'
import './../styles/loan.css'

const base = import.meta.env.VITE_BASE_URL || '/'

const ReturnDialog = ({ loan, onClose, onReturned, onConflict }) => {
    const dialogRef = useRef(null)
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
            const response = await fetch(`${base}api/loans/${loan.id_emprunt}/return`, {
                method: 'POST',
                credentials: 'include'
            })
            if (response.ok) {
                onReturned(await response.json())
                return
            }
            if (response.status === 401 || response.status === 403) {
                setError('Session expirée, veuillez vous reconnecter')
                return
            }
            const data = await response.json().catch(() => ({}))
            setError(data.message || 'Une erreur est survenue')
            // 404 / 409 : la liste affichée n'est plus à jour
            if (response.status === 404 || response.status === 409) onConflict()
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
                <h3>Rendre « {loan.livre.titre} »</h3>
                <p className="borrow-dialog-text">Confirmez-vous le retour de ce livre ?</p>
                {error && <p className="error-message">{error}</p>}
                <div className="borrow-dialog-actions">
                    <button type="button" className="loan-btn loan-btn-secondary" onClick={onClose} disabled={submitting}>
                        Annuler
                    </button>
                    <button type="submit" className="loan-btn" disabled={submitting}>
                        <FontAwesomeIcon icon={faRotateLeft} />
                        {submitting ? 'Retour…' : 'Confirmer'}
                    </button>
                </div>
            </form>
        </dialog>
    )
}

ReturnDialog.propTypes = {
    loan: PropTypes.shape({
        id_emprunt: PropTypes.number.isRequired,
        livre: PropTypes.shape({
            titre: PropTypes.string.isRequired
        }).isRequired
    }).isRequired,
    onClose: PropTypes.func.isRequired,
    onReturned: PropTypes.func.isRequired,
    onConflict: PropTypes.func.isRequired
}

export default ReturnDialog
