import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import testUtils from '@adonisjs/core/services/test_utils'
import queue from '@adonisjs/queue/services/main'
import mail from '@adonisjs/mail/services/main'
import type { JobContext } from '@adonisjs/queue/types'
import Movie from '#models/movie'
import User from '#models/user'
import MovieFollow from '#models/movie_follow'
import DispatchReleaseAlerts from '#jobs/dispatch_release_alerts'
import SendReleaseAlert from '#jobs/send_release_alert'
import MovieReleaseAlert from '#mails/movie_release_alert'
import releaseAlertService, {
  MAX_DAYS_LATE,
  releaseAlertDedupId,
} from '#services/release_alert_service'
import { todayInParis } from '#utils/dates'
import { Role } from '#enums/roles'

/**
 * Runs against the app database inside a transaction rolled back after
 * each test. Queue and mail are faked. The app database may hold other
 * follows, so assertions only look at the rows created here.
 */
test.group('Release alerts', (group) => {
  let fake: ReturnType<typeof queue.fake>

  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    fake = queue.fake()
    return () => queue.restore()
  })

  const today = () => DateTime.fromISO(todayInParis())

  async function makeMovie(releaseDate: DateTime | null, title = 'Film de test') {
    return Movie.create({
      tmdbId: 900_000_000 + Math.floor(Math.random() * 1_000_000),
      title,
      releaseDate,
    })
  }

  let userCount = 0
  async function makeUser() {
    userCount++
    return User.create({
      email: `alert-test-${Date.now()}-${userCount}@example.com`,
      password: 'secret',
      firstName: 'Mary Jane',
      role: Role.USER,
    })
  }

  async function follow(user: User, movie: Movie, alertSentAt: DateTime | null = null) {
    return MovieFollow.create({ userId: user.id, movieId: movie.id, alertSentAt })
  }

  function runJob(followId: number) {
    const job = new SendReleaseAlert()
    job.$hydrate({ followId }, {} as JobContext)
    return job.execute()
  }

  test('selects unsent alerts of movies released today or up to MAX_DAYS_LATE days ago', async ({
    assert,
  }) => {
    const user = await makeUser()
    const day = today()

    const releasedToday = await follow(user, await makeMovie(day))
    const yesterday = await follow(user, await makeMovie(day.minus({ days: 1 })))
    const oldestAllowed = await follow(user, await makeMovie(day.minus({ days: MAX_DAYS_LATE })))
    await follow(user, await makeMovie(day.minus({ days: MAX_DAYS_LATE + 1 })))
    await follow(user, await makeMovie(day.plus({ days: 1 })))
    await follow(user, await makeMovie(null))
    await follow(user, await makeMovie(day), DateTime.now())

    const allDue = await releaseAlertService.due(todayInParis())
    const due = allDue.filter((f) => f.userId === user.id)

    assert.sameMembers(
      due.map((f) => f.id),
      [releasedToday.id, yesterday.id, oldestAllowed.id]
    )
    assert.equal(due[0].user.email, user.email)
  })

  test('the dispatch job queues one deduplicated email job per due alert', async ({ assert }) => {
    const first = await makeUser()
    const second = await makeUser()
    const movie = await makeMovie(today())
    const followA = await follow(first, movie)
    const followB = await follow(second, movie)
    const alreadySent = await follow(first, await makeMovie(today()), DateTime.now())

    const job = new DispatchReleaseAlerts()
    job.$hydrate({}, {} as JobContext)
    await job.execute()

    for (const f of [followA, followB]) {
      fake.assertPushed(SendReleaseAlert, { queue: 'mails', payload: { followId: f.id } })
      const pushed = fake.findPushed(SendReleaseAlert, { payload: { followId: f.id } })
      assert.equal(pushed?.job.dedup?.id, `SendReleaseAlert::${releaseAlertDedupId(f.id)}`)
    }
    fake.assertNotPushed(SendReleaseAlert, { payload: { followId: alreadySent.id } })
  })

  test('sends the alert once, then skips it', async ({ assert }) => {
    const { mails } = mail.fake()
    const user = await makeUser()
    const movie = await makeMovie(today(), 'Dune : Troisième partie')
    const f = await follow(user, movie)

    await runJob(f.id)
    await runJob(f.id)

    mails.assertSentCount(MovieReleaseAlert, 1)
    mails.assertSent(MovieReleaseAlert, ({ message }) => {
      message.assertTo(user.email)
      message.assertSubject("Sortie aujourd'hui : Dune : Troisième partie")
      message.assertTextIncludes(`/movies/${movie.id}`)
      return true
    })
    await f.refresh()
    assert.isNotNull(f.alertSentAt)

    mail.restore()
  })

  test('a late alert says the movie is already out', async () => {
    const { mails } = mail.fake()
    const user = await makeUser()
    const f = await follow(user, await makeMovie(today().minus({ days: 2 }), 'Bad Day'))

    await runJob(f.id)

    mails.assertSent(MovieReleaseAlert, ({ message }) => {
      message.assertSubject('Déjà en salle : Bad Day')
      return true
    })
    mail.restore()
  })

  test('a failed email leaves the alert unsent', async ({ assert }) => {
    const user = await makeUser()
    const f = await follow(user, await makeMovie(today()))

    const send = mail.send
    mail.send = async () => {
      throw new Error('connect ECONNREFUSED 127.0.0.1:1025')
    }
    try {
      await assert.rejects(() => runJob(f.id), /ECONNREFUSED/)
    } finally {
      mail.send = send
    }

    await f.refresh()
    assert.isNull(f.alertSentAt)
  })
})
