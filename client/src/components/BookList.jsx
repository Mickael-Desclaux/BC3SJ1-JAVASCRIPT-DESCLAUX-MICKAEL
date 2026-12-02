import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { format, parseISO } from 'date-fns'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faBookOpen } from '@fortawesome/free-solid-svg-icons'
import BorrowDialog from './BorrowDialog'
import './../styles/booklist.css'
import './../styles/loan.css'

const BookList = () => {
    const navigate = useNavigate()
    const [books, setBooks] = useState([])
    const [userRole, setUserRole] = useState('')
    const [bookToBorrow, setBookToBorrow] = useState(null)
    const base = import.meta.env.VITE_BASE_URL || '/'
    // '' tant que la session n'est pas connue : on n'affiche pas la colonne en attendant
    const isLoggedIn = userRole !== '' && userRole !== 'Guest'

    const fetchBooks = () => {
        fetch(base+'api/books', {
            credentials: 'include'
        })
            .then(response => response.json())
            .then(data => setBooks(data))
            .catch(error => console.error('Erreur:', error))
    }

    useEffect(() => {
        fetchBooks()
        fetch(base+'api/session', {
            credentials: 'include'
        })
            .then(response => {
                if(response.status === 200) return response.json()
                else throw new Error("Account not found")
            })
            .then(data => setUserRole(data.user.role || 'Guest'))
            .catch(error => setUserRole('Guest'))
    }, [])

    const handleBorrowed = (loan) => {
        const dueDate = format(parseISO(loan.date_retour_prevue), 'dd/MM/yyyy')
        toast.success(`« ${bookToBorrow.titre} » emprunté, retour prévu le ${dueDate}`)
        setBookToBorrow(null)
        fetchBooks()
    }

    const handleAddBook = () => {
        navigate('/add_book')
    }

    const handleHome = () => {
        navigate('/')
    }

    return (
        <div className="container">
            <h2>Liste des Livres - Librairie XYZ</h2>
            {books.length > 0 ? (
                <table>
                    <thead>
                        <tr>
                            <th>Image</th>
                            <th>Titre</th>
                            <th>Auteur</th>
                            <th>Date de publication</th>
                            <th>Statut</th>
                            <th>Détails</th>
                            {isLoggedIn && <th>Emprunt</th>}
                        </tr>
                    </thead>
                    <tbody>
                        {books.map(book => (
                            <tr key={book.id}>
                                <td><img className="book-image" src={book.photo_url} alt={book.titre} /></td>
                                <td>{book.titre}</td>
                                <td>{book.auteur}</td>
                                <td>{book.date_publication}</td>
                                <td>{book.statut}</td>
                                <td><a href={`${base}book/${book.id}`}>Voir les détails</a></td>
                                {isLoggedIn && (
                                    <td>
                                        {book.statut === 'disponible' ? (
                                            <button className="loan-btn" onClick={() => setBookToBorrow(book)}>
                                                <FontAwesomeIcon icon={faBookOpen} />
                                                Emprunter
                                            </button>
                                        ) : (
                                            <button className="loan-btn loan-btn-unavailable" disabled>
                                                Indisponible
                                            </button>
                                        )}
                                    </td>
                                )}
                            </tr>
                        ))}
                    </tbody>
                </table>
            ) : (
                <p>Erreur lors de la récupération des livres.</p>
            )}
            {userRole === 'admin' && (
                <button onClick={handleAddBook}>Ajouter un livre</button>
            )}
            <button onClick={handleHome}>Retour à l'accueil</button>
            {bookToBorrow && (
                <BorrowDialog
                    book={bookToBorrow}
                    onClose={() => setBookToBorrow(null)}
                    onBorrowed={handleBorrowed}
                    onConflict={fetchBooks}
                />
            )}
        </div>
    );
};

export default BookList