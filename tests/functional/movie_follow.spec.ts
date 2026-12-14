import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import queue from '@adonisjs/queue/services/main'
import mail from '@adonisjs/mail/services/main'
import type { JobContext } from '@adonisjs/queue/types'
import Movie from '#models/movie'
import User from '#models/user'
import MovieFollow from '#models/movie_follow'
import SendFollowConfirmation from '#jobs/send_follow_confirmation'
import MovieFollowConfirmation from '#mails/movie_follow_confirmation'
import movieFollowService from '#services/movie_follow_service'
import { todayInParis } from '#utils/dates'
import { Role } from '#enums/roles'

/**
 * Runs against the app database inside a transaction rolled back after
 * each test: nothing written here survives. The queue is faked, so no job
 * reaches queue_jobs.
 */
test.group('Movie follows', (group) => {
  let fake: ReturnType<typeof queue.fake>

  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    fake = queue.fake()
    return () => queue.restore()
  })

  async function makeMovie(releaseDate: DateTime) {
    return Movie.create({
      tmdbId: 900_000_000 + Math.floor(Math.random() * 1_000_000),
      title: 'Film de test',
      releaseDate,
    })
  }

  async function makeUser() {
    return User.create({
      email: `follow-test-${Date.now()}@example.com`,
      password: 'secret',
      firstName: 'Mary Jane',
      role: Role.USER,
    })
  }

  const today = () => DateTime.fromISO(todayInParis())

  test('the app connection enforces foreign keys', async ({ assert }) => {
    const [row] = await db.rawQuery('PRAGMA foreign_keys')
    assert.equal(row.foreign_keys, 1)
  })

  test('refuses to follow a released movie', async ({ assert }) => {
    const user = await makeUser()
    const released = await makeMovie(today())

    assert.equal(await movieFollowService.follow(user, released), 'released')
    assert.isNull(await MovieFollow.findBy({ userId: user.id, movieId: released.id }))
    fake.assertNothingPushed()
  })

  test('follows an upcoming movie once and queues one confirmation', async ({ assert }) => {
    const user = await makeUser()
    const upcoming = await makeMovie(today().plus({ days: 1 }))

    assert.equal(await movieFollowService.follow(user, upcoming), 'followed')
    assert.equal(await movieFollowService.follow(user, upcoming), 'already_following')

    const follows = await MovieFollow.query().where({ userId: user.id, movieId: upcoming.id })
    assert.lengthOf(follows, 1)
    fake.assertPushedCount(1)
    fake.assertPushed(SendFollowConfirmation, {
      queue: 'mails',
      payload: { followId: follows[0].id },
    })
    assert.isTrue(await movieFollowService.isFollowing(user, upcoming))
  })

  test('the database rejects a duplicate follow', async ({ assert }) => {
    const user = await makeUser()
    const upcoming = await makeMovie(today().plus({ days: 1 }))
    await MovieFollow.create({ userId: user.id, movieId: upcoming.id })

    await assert.rejects(
      () => MovieFollow.create({ userId: user.id, movieId: upcoming.id }),
      /UNIQUE constraint failed/
    )
  })

  test('unfollows, and deleting a movie deletes its follows', async ({ assert }) => {
    const user = await makeUser()
    const first = await makeMovie(today().plus({ days: 1 }))
    const second = await makeMovie(today().plus({ days: 2 }))
    await movieFollowService.follow(user, first)
    await movieFollowService.follow(user, second)

    assert.isTrue(await movieFollowService.unfollow(user, first.id))
    assert.isFalse(await movieFollowService.unfollow(user, first.id))

    await second.delete()
    assert.lengthOf(await MovieFollow.query().where('userId', user.id), 0)
  })

  test('the job sends the confirmation email, or skips a removed follow', async () => {
    const { mails } = mail.fake()
    const user = await makeUser()
    const upcoming = await makeMovie(DateTime.fromISO('2027-01-01'))
    const follow = await MovieFollow.create({ userId: user.id, movieId: upcoming.id })

    const job = new SendFollowConfirmation()
    job.$hydrate({ followId: follow.id }, {} as JobContext)
    await job.execute()

    mails.assertSentCount(MovieFollowConfirmation, 1)
    mails.assertSent(MovieFollowConfirmation, ({ message }) => {
      message.assertTo(user.email)
      message.assertSubject('Vous suivez « Film de test »')
      message.assertTextIncludes('Sortie prévue en salle le 1er janvier 2027')
      message.assertTextIncludes(`/movies/${upcoming.id}`)
      return true
    })

    await follow.delete()
    await job.execute()
    mails.assertSentCount(MovieFollowConfirmation, 1)

    mail.restore()
  })
})
