import { type Data } from '@generated/data'
import { Link } from '@adonisjs/inertia/react'

/**
 * "rating": year and TMDB rating (default).
 * "release": release date in words, for movies not out yet, whose rating
 * means nothing.
 */
export type MovieCardDisplay = 'rating' | 'release'

type MovieCardProps = {
  movie: Data.Movie.Variants['toSummary']
  display?: MovieCardDisplay
}

export default function MovieCard({ movie, display = 'rating' }: MovieCardProps) {
  return (
    <Link route="movies.show" routeParams={{ id: movie.id }}>
      {movie.posterUrl ? (
        <img src={movie.posterUrl} alt={movie.title} loading="lazy" />
      ) : (
        <div className="poster-placeholder">Pas d&apos;affiche</div>
      )}
      <h3>{movie.title}</h3>
      {display === 'release' ? (
        <p>
          {movie.releaseDateText ? `Sortie le ${movie.releaseDateText}` : 'Date de sortie inconnue'}
        </p>
      ) : (
        <p>
          {movie.releaseYear ?? '—'} · {movie.voteAverage.toFixed(1)}/10
        </p>
      )}
    </Link>
  )
}
