import { expect, test } from '@playwright/test';

const MOCK_VENUES = [
  {
    id: 1,
    slug: 'limketkai-pickleball-center',
    name: 'Limketkai Pickleball Center',
    address: 'Limketkai Center, Lapasan, Cagayan de Oro',
    city: 'Cagayan de Oro',
    status: 'ACTIVE',
    openHour: 6,
    closeHour: 22,
    paymentInstructions: 'GCash 0917-000-0001 — send last 5 digits of ref # after booking.',
    courtCount: 2,
    minRatePhp: 250,
    maxRatePhp: 300,
  },
  {
    id: 2,
    slug: 'bulua-pickleball-pavilion',
    name: 'Bulua Pickleball Pavilion',
    address: 'Zone 5, Bulua, Cagayan de Oro',
    city: 'Cagayan de Oro',
    status: 'ACTIVE',
    openHour: 6,
    closeHour: 22,
    paymentInstructions: 'Pay via Maya or cash at reception.',
    courtCount: 2,
    minRatePhp: 210,
    maxRatePhp: 210,
  },
];

const MOCK_PLAYER = {
  id: 10,
  email: 'player@example.com',
  fullName: 'Juan Dela Cruz',
  phone: '+639171234567',
  city: 'Cagayan de Oro',
  role: 'USER',
  status: 'ACTIVE',
};

test.describe('DinkToGo E2E Smoke Suite', () => {
  test('renders Active Venues, dynamic header badge, search filter, and footer copyright', async ({
    page,
  }) => {
    await page.route('**/api/me', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ user: null }),
      }),
    );
    await page.route('**/api/venues', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: MOCK_VENUES }),
      }),
    );

    await page.goto('/');

    await expect(page.getByRole('heading', { level: 1 })).toContainText('CLAIM YOUR COURT');
    await expect(page.getByText('2 VENUES AVAILABLE!')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'ACTIVE VENUES' })).toBeVisible();
    await expect(page.getByText('Limketkai Pickleball Center')).toBeVisible();
    await expect(page.getByText('Bulua Pickleball Pavilion')).toBeVisible();

    // Search by street address reveals matching venue only
    await page.getByLabel('Search Venue or Address').fill('Bulua');
    await expect(page.getByText('Bulua Pickleball Pavilion')).toBeVisible();
    await expect(page.getByText('Limketkai Pickleball Center')).toBeHidden();

    // Footer copyright link opens in new tab
    const footerLink = page.getByRole('link', { name: 'rommel.is-a.dev' });
    await expect(footerLink).toHaveAttribute('target', '_blank');
  });

  test('signup page switches between Player and Court Owner fields', async ({ page }) => {
    await page.route('**/api/me', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ user: null }),
      }),
    );
    await page.route('**/api/venues', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [] }),
      }),
    );

    await page.goto('/signup');

    await expect(page.getByRole('heading', { level: 1 })).toContainText('CREATE YOUR ACCOUNT');
    await page.getByLabel(/Court Owner/i).check();
    await expect(page.getByLabel(/Business \/ Venue Name/i)).toBeVisible();
    await expect(page.getByLabel(/Full Venue Address/i)).toBeVisible();
  });

  test('booking happy path (201) and double-booking conflict (409 SLOT_TAKEN)', async ({
    page,
  }) => {
    await page.route('**/api/me', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ user: MOCK_PLAYER }),
      }),
    );
    await page.route('**/api/notifications', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [] }),
      }),
    );
    await page.route('**/api/venues', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: MOCK_VENUES }),
      }),
    );
    await page.route('**/api/venues/limketkai-pickleball-center', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...MOCK_VENUES[0],
          courts: [
            {
              id: 101,
              code: 'CT-01',
              name: 'Court 01',
              surfaceType: 'INDOOR_AC',
              hourlyRatePhp: 250,
              status: 'ACTIVE',
            },
          ],
        }),
      }),
    );
    await page.route('**/api/courts/101/availability**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          court: {
            id: 101,
            venueId: 1,
            code: 'CT-01',
            name: 'Court 01',
            surfaceType: 'INDOOR_AC',
            hourlyRatePhp: 250,
            status: 'ACTIVE',
            openHour: 6,
            closeHour: 22,
          },
          occupiedSlots: [],
          blocks: [],
        }),
      }),
    );

    let bookingAttempts = 0;
    await page.route('**/api/bookings', (route) => {
      if (route.request().method() !== 'POST') {
        return route.continue();
      }
      bookingAttempts += 1;
      if (bookingAttempts === 1) {
        return route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({
            error: {
              code: 'SLOT_TAKEN',
              message: 'That slot was just claimed by another player. Pick another hour.',
            },
          }),
        });
      }
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          bookingId: 99,
          status: 'PENDING',
          totalPhp: 250,
          expiresAt: '2026-12-10T18:00:00Z',
        }),
      });
    });

    // Visit a future date using the human-readable venue slug
    await page.goto('/venues/limketkai-pickleball-center?date=2099-01-15');

    const firstOpenSlot = page.locator('button.slot-btn[data-state="open"]').first();
    await expect(firstOpenSlot).toBeVisible();
    await firstOpenSlot.click();

    // Attempt 1 -> 409 SLOT_TAKEN conflict banner shown
    await page.getByRole('button', { name: /Request Booking/i }).click();
    await expect(page.getByRole('alert')).toContainText('just claimed by another player');

    // Attempt 2 -> 201 Created
    await firstOpenSlot.click();
    await page.getByRole('button', { name: /Request Booking/i }).click();
    await expect(page.getByText(/BOOKING REQUEST SENT|HOLD CONFIRMED/i)).toBeVisible();
  });
});
