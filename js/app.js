(function () {
  "use strict";

  const domain = window.FitnessDomain;
  const storage = window.FitnessStorage;
  const view = document.querySelector("#view");
  const notice = document.querySelector("#notice");
  const storageError = document.querySelector("#storage-error");
  const accountSelect = document.querySelector("#account-select");
  const roleButtons = Array.from(document.querySelectorAll("[data-role]"));
  const roleEyebrow = document.querySelector("#role-eyebrow");
  const pageTitle = document.querySelector("#page-title");
  const pageDescription = document.querySelector("#page-description");

  let state;
  let storageReady = true;
  let trainerScheduleDate = localDateString(new Date());
  let clientBookingDate = tomorrowString();
  let clientBookingTrainerId = "";

  try {
    state = storage.load();
  } catch (error) {
    state = domain.createInitialData();
    storageReady = false;
    storageError.textContent = error.message || "Не удалось загрузить сохранённые данные.";
    storageError.hidden = false;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[character]);
  }

  function formatDate(date, time) {
    const value = new Date(`${date}T${time}:00`);
    return `${value.toLocaleDateString("ru-RU", {
      weekday: "short",
      day: "numeric",
      month: "long"
    })}, ${time}`;
  }

  function formatTimestamp(value) {
    return new Date(value).toLocaleDateString("ru-RU", {
      day: "numeric",
      month: "long",
      year: "numeric"
    });
  }

  function localDateString(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function tomorrowString() {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return localDateString(tomorrow);
  }

  function statusLabel(status) {
    return {
      pending: "Ожидает подтверждения",
      confirmed: "Подтверждена",
      rejected: "Отклонена",
      completed: "Завершена",
      cancelled: "Отменена"
    }[status] || "Неизвестный статус";
  }

  function statusBadge(status) {
    return `<span class="status-badge status-${escapeHtml(status)}">${statusLabel(status)}</span>`;
  }

  function progressMarkup(trainingPackage) {
    const remaining = trainingPackage.capacity - trainingPackage.used;
    const message = trainingPackage.status === "awaiting_payment"
      ? `<p class="inline-status">Пакет завершён. Необходимо оплатить следующий.</p>`
      : "";

    return `
      <div class="stats-grid">
        <div class="stat">
          <span class="stat-label">Использовано</span>
          <span class="stat-value">${trainingPackage.used}</span>
        </div>
        <div class="stat">
          <span class="stat-label">Осталось</span>
          <span class="stat-value">${remaining}</span>
        </div>
        <div class="stat">
          <span class="stat-label">В пакете</span>
          <span class="stat-value">${trainingPackage.capacity}</span>
        </div>
      </div>
      <div class="progress-row">
        <span>Прогресс пакета ${trainingPackage.number}</span>
        <span>${trainingPackage.used} из ${trainingPackage.capacity}</span>
      </div>
      <div class="progress-track" role="progressbar" aria-label="Прогресс пакета ${trainingPackage.number}" aria-valuemin="0" aria-valuemax="${trainingPackage.capacity}" aria-valuenow="${trainingPackage.used}">
        <div class="progress-fill" style="width: ${trainingPackage.used / trainingPackage.capacity * 100}%"></div>
      </div>
      ${message}`;
  }

  function scheduleStatusLabel(status) {
    return {
      free: "Свободно",
      pending: "Ожидает подтверждения",
      confirmed: "Подтверждено",
      completed: "Завершено"
    }[status];
  }

  function renderTrainerSchedule(trainerId, date) {
    if (!date) return '<p class="empty-state">Выберите дату расписания.</p>';

    return domain.getTrainerDaySchedule(state, trainerId, date).map((slot) => {
      const client = slot.clientId
        ? state.clients.find((item) => item.id === slot.clientId)
        : null;
      return `
        <div class="schedule-slot schedule-slot-${slot.status}" role="listitem">
          <strong>${slot.start}–${slot.end}</strong>
          <span>${scheduleStatusLabel(slot.status)}</span>
          ${client ? `<small>${escapeHtml(client.name)}</small>` : ""}
        </div>`;
    }).join("");
  }

  function renderClientAvailability(client) {
    const dateInput = document.querySelector("#booking-date");
    const trainerInput = document.querySelector("#booking-trainer");
    const timeInput = document.querySelector("#booking-time");
    const slotsContainer = document.querySelector("#availability-slots");
    const selectedLabel = document.querySelector("#selected-slot-label");
    const submitButton = document.querySelector("#booking-submit");
    if (!dateInput || !trainerInput || !timeInput || !slotsContainer || !selectedLabel || !submitButton) return;

    const date = dateInput.value;
    const trainerId = trainerInput.value;
    const selectedTime = timeInput.value;
    const schedule = domain.getTrainerDaySchedule(state, trainerId, date);

    slotsContainer.innerHTML = schedule.map((slot) => {
      const past = slot.status === "free" && !domain.isFutureSlot(date, slot.start);
      const status = past ? "Прошло" : scheduleStatusLabel(slot.status);
      const disabled = slot.status !== "free" || past;
      const selected = slot.start === selectedTime;
      return `
        <button
          class="time-slot ${disabled ? `time-slot-${past ? "past" : slot.status}` : "time-slot-free"}${selected ? " is-selected" : ""}"
          type="button"
          data-slot-time="${slot.start}"
          aria-pressed="${selected}"
          ${disabled ? "disabled" : ""}
        >
          <strong>${slot.start}–${slot.end}</strong>
          <span>${past ? status : disabled ? `Занято · ${status}` : status}</span>
        </button>`;
    }).join("");

    const selectedSlot = schedule.find((slot) => slot.start === selectedTime);
    selectedLabel.textContent = selectedSlot && selectedSlot.status === "free"
      ? `Выбран интервал ${selectedSlot.start}–${selectedSlot.end}`
      : "";
    submitButton.disabled = !storageReady ||
      !selectedSlot ||
      selectedSlot.status !== "free" ||
      !domain.isFutureSlot(date, selectedSlot.start) ||
      domain.getCurrentPackage(state, client.id).status !== "active";
  }

  function getAccountLabel(user) {
    if (user.role === "trainer") {
      return state.trainers.find((trainer) => trainer.id === user.trainerId)?.name || "Тренер";
    }
    return state.clients.find((client) => client.id === user.clientId)?.name || "Подопечный";
  }

  function renderAccountControls(activeUser) {
    const roleUsers = state.users.filter((user) => user.role === activeUser.role);
    roleButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.role === activeUser.role));
      button.disabled = !storageReady;
    });
    accountSelect.innerHTML = roleUsers.map((user) =>
      `<option value="${escapeHtml(user.id)}"${user.id === activeUser.id ? " selected" : ""}>${escapeHtml(getAccountLabel(user))}</option>`
    ).join("");
    accountSelect.disabled = !storageReady || roleUsers.length < 2;
  }

  function renderTrainer(trainer) {
    const clients = state.clients.filter((client) => client.trainerIds.includes(trainer.id));
    const clientById = new Map(state.clients.map((client) => [client.id, client]));
    const pending = state.bookings
      .filter((booking) => booking.trainerId === trainer.id && booking.status === "pending")
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
    const upcoming = state.bookings
      .filter((booking) => booking.trainerId === trainer.id && booking.status === "confirmed")
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
    const completed = state.completedWorkouts
      .filter((workout) => workout.trainerId === trainer.id)
      .sort((a, b) => b.completedAt.localeCompare(a.completedAt));

    roleEyebrow.textContent = "Панель тренера";
    pageTitle.textContent = "Ваши тренировки под контролем";
    pageDescription.textContent = `Здравствуйте, ${trainer.name}. Управляйте заявками, занятиями и пакетами подопечных.`;

    const clientCards = clients.map((client) => {
      const trainingPackage = domain.getCurrentPackage(state, client.id);
      const packageHistory = state.trainingPackages
        .filter((item) => item.clientId === client.id && item.status === "archived")
        .sort((a, b) => b.number - a.number);
      const historyMarkup = packageHistory.length
        ? `<p class="item-meta">Завершённые пакеты: ${packageHistory.map((item) => `№${item.number}`).join(", ")}</p>`
        : "";
      const paymentButton = trainingPackage.status === "awaiting_payment"
        ? `<div class="button-row"><button class="button button-small" type="button" data-action="confirm-payment" data-client-id="${escapeHtml(client.id)}">Подтвердить оплату</button></div>`
        : "";

      return `
        <article class="summary-card">
          <div class="section-heading">
            <div>
              <h3 class="item-title">${escapeHtml(client.name)}</h3>
              <p class="item-meta">Подопечный · пакет №${trainingPackage.number}</p>
            </div>
            <span class="count-badge">${trainingPackage.used}/${trainingPackage.capacity}</span>
          </div>
          <div class="progress-track" role="progressbar" aria-label="Пакет подопечного ${escapeHtml(client.name)}" aria-valuemin="0" aria-valuemax="${trainingPackage.capacity}" aria-valuenow="${trainingPackage.used}">
            <div class="progress-fill" style="width: ${trainingPackage.used / trainingPackage.capacity * 100}%"></div>
          </div>
          <p class="item-meta">Осталось занятий: ${trainingPackage.capacity - trainingPackage.used}</p>
          ${historyMarkup}
          ${trainingPackage.status === "awaiting_payment" ? '<p class="inline-status">Пакет завершён. Ожидается оплата.</p>' : ""}
          ${paymentButton}
        </article>`;
    }).join("") || '<p class="empty-state">У этого тренера пока нет подопечных.</p>';

    const pendingItems = pending.map((booking) => `
      <article class="list-item">
        <div>
          <h3 class="item-title">${escapeHtml(clientById.get(booking.clientId)?.name || "Подопечный")}</h3>
          <p class="item-meta">${formatDate(booking.date, booking.time)} · заявка отправлена ${formatTimestamp(booking.createdAt)}</p>
          ${statusBadge(booking.status)}
        </div>
        <div class="item-actions">
          <button class="button button-small" type="button" data-action="update-booking" data-status="confirmed" data-booking-id="${escapeHtml(booking.id)}">Подтвердить</button>
          <button class="button button-danger button-small" type="button" data-action="update-booking" data-status="rejected" data-booking-id="${escapeHtml(booking.id)}">Отклонить</button>
        </div>
      </article>`).join("") || '<p class="empty-state">Новых заявок пока нет.</p>';

    const upcomingItems = upcoming.map((booking) => `
      <article class="list-item">
        <div>
          <h3 class="item-title">${escapeHtml(clientById.get(booking.clientId)?.name || "Подопечный")}</h3>
          <p class="item-meta">${formatDate(booking.date, booking.time)}</p>
          ${statusBadge(booking.status)}
        </div>
        <div class="item-actions">
          <button class="button button-small" type="button" data-action="update-booking" data-status="completed" data-booking-id="${escapeHtml(booking.id)}">Тренировка завершена</button>
        </div>
      </article>`).join("") || '<p class="empty-state">Подтверждённых тренировок пока нет.</p>';

    const completedItems = completed.map((workout) => {
      const booking = state.bookings.find((item) => item.id === workout.bookingId);
      const client = clientById.get(workout.clientId);
      return `
        <article class="list-item">
          <div>
            <h3 class="item-title">${escapeHtml(client?.name || "Подопечный")}</h3>
            <p class="item-meta">${booking ? formatDate(booking.date, booking.time) : ""} · отмечена ${formatTimestamp(workout.completedAt)}</p>
          </div>
          ${statusBadge("completed")}
        </article>`;
    }).join("") || '<p class="empty-state">Завершённые тренировки появятся здесь.</p>';
    const scheduleDate = trainerScheduleDate;

    view.innerHTML = `
      <div class="grid">
        <section class="section-card wide" aria-labelledby="clients-heading">
          <div class="section-heading">
            <div>
              <h2 id="clients-heading">Подопечные и пакеты</h2>
              <p class="section-description">Счётчик меняется только после отметки о проведённой тренировке.</p>
            </div>
            <span class="count-badge">${clients.length} подопечных</span>
          </div>
          <div class="grid">${clientCards}</div>
        </section>
        <section class="section-card wide" aria-labelledby="daily-schedule-heading">
          <div class="section-heading">
            <div>
              <h2 id="daily-schedule-heading">Дневное расписание</h2>
              <p class="section-description">Состояние каждого часового интервала выбранного дня.</p>
            </div>
            <div class="field schedule-date-field">
              <label for="trainer-schedule-date">Дата расписания</label>
              <input id="trainer-schedule-date" type="date" value="${scheduleDate}">
            </div>
          </div>
          <div class="schedule-grid" id="trainer-schedule-grid" role="list">
            ${renderTrainerSchedule(trainer.id, scheduleDate)}
          </div>
          <div class="schedule-legend" aria-label="Статусы интервалов">
            <span><i class="legend-dot legend-free"></i>Свободно</span>
            <span><i class="legend-dot legend-pending"></i>Ожидает подтверждения</span>
            <span><i class="legend-dot legend-confirmed"></i>Подтверждено</span>
            <span><i class="legend-dot legend-completed"></i>Завершено</span>
          </div>
        </section>
        <section class="section-card" aria-labelledby="requests-heading">
          <div class="section-heading">
            <div>
              <h2 id="requests-heading">Заявки на тренировку</h2>
              <p class="section-description">Подтвердите или отклоните время.</p>
            </div>
            <span class="count-badge">${pending.length}</span>
          </div>
          <div class="item-list">${pendingItems}</div>
        </section>
        <section class="section-card" aria-labelledby="upcoming-heading">
          <div class="section-heading">
            <div>
              <h2 id="upcoming-heading">Предстоящие тренировки</h2>
              <p class="section-description">После занятия отметьте его завершение.</p>
            </div>
            <span class="count-badge">${upcoming.length}</span>
          </div>
          <div class="item-list">${upcomingItems}</div>
        </section>
        <section class="section-card wide" aria-labelledby="completed-heading">
          <div class="section-heading">
            <div>
              <h2 id="completed-heading">Завершённые тренировки</h2>
              <p class="section-description">История занятий подопечных тренера.</p>
            </div>
            <span class="count-badge">${completed.length}</span>
          </div>
          <div class="item-list">${completedItems}</div>
        </section>
      </div>`;
  }

  function renderClient(client) {
    const trainer = state.trainers.find((item) => item.id === client.trainerId);
    const trainingPackage = domain.getCurrentPackage(state, client.id);
    const bookings = state.bookings
      .filter((booking) => booking.clientId === client.id)
      .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
    const workouts = state.completedWorkouts
      .filter((workout) => workout.clientId === client.id)
      .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
    const packages = state.trainingPackages
      .filter((item) => item.clientId === client.id)
      .sort((a, b) => b.number - a.number);
    const bookingItems = bookings.map((booking) => `
      <article class="list-item">
        <div>
          <h3 class="item-title">${formatDate(booking.date, booking.time)}</h3>
          <p class="item-meta">Тренер: ${escapeHtml(state.trainers.find((item) => item.id === booking.trainerId)?.name || trainer.name)}</p>
          ${statusBadge(booking.status)}
        </div>
        ${["pending", "confirmed"].includes(booking.status)
          ? `<div class="item-actions"><button class="button button-danger button-small" type="button" data-action="update-booking" data-status="cancelled" data-booking-id="${escapeHtml(booking.id)}">Отменить запись</button></div>`
          : ""}
      </article>`).join("") || '<p class="empty-state">У вас пока нет записей. Выберите удобное время.</p>';
    const workoutItems = workouts.map((workout) => {
      const booking = state.bookings.find((item) => item.id === workout.bookingId);
      return `
        <article class="list-item">
          <div>
            <h3 class="item-title">${booking ? formatDate(booking.date, booking.time) : "Тренировка"}</h3>
            <p class="item-meta">Занятие отмечено ${formatTimestamp(workout.completedAt)}</p>
          </div>
          ${statusBadge("completed")}
        </article>`;
    }).join("") || '<p class="empty-state">История завершённых занятий пока пуста.</p>';
    const packageHistory = packages.map((item) => `
      <div class="package-history-item">
        <span>Пакет №${item.number} · ${item.used}/${item.capacity}</span>
        <span>${item.status === "archived" ? `Оплачен ${item.paidAt ? formatTimestamp(item.paidAt) : ""}` : item.status === "awaiting_payment" ? "Ожидает оплаты" : "Активен"}</span>
      </div>`).join("");
    if (!client.trainerIds.includes(clientBookingTrainerId)) {
      clientBookingTrainerId = client.trainerId;
    }
    const trainerOptions = state.trainers
      .filter((item) => client.trainerIds.includes(item.id))
      .map((item) => `<option value="${escapeHtml(item.id)}"${item.id === clientBookingTrainerId ? " selected" : ""}>${escapeHtml(item.name)}</option>`)
      .join("");

    roleEyebrow.textContent = "Панель подопечного";
    pageTitle.textContent = "Ваш план тренировок";
    pageDescription.textContent = "Записывайтесь к тренеру, следите за пакетом и просматривайте историю занятий.";

    view.innerHTML = `
      <section class="profile-card" aria-label="Мой профиль">
        <div>
          <p class="eyebrow">Мой профиль</p>
          <h2 class="profile-name">${escapeHtml(client.name)}</h2>
          <p class="profile-detail">Мой тренер: ${escapeHtml(trainer.name)}</p>
        </div>
        <span class="count-badge">Демо-подопечный</span>
      </section>
      <section class="section-card" aria-labelledby="my-package-heading">
        <div class="section-heading">
          <div>
            <h2 id="my-package-heading">Мой пакет тренировок</h2>
            <p class="section-description">Занятие спишется только после его проведения тренером.</p>
          </div>
          <span class="count-badge">Пакет №${trainingPackage.number}</span>
        </div>
        ${progressMarkup(trainingPackage)}
      </section>
      <section class="section-card" aria-labelledby="booking-heading">
        <div class="section-heading">
          <div>
            <h2 id="booking-heading">Записаться на тренировку</h2>
            <p class="section-description">Интервалы по ${domain.WORKOUT_DURATION_MINUTES} минут с ${domain.WORK_START_TIME} до ${domain.WORK_END_TIME}. Заявка будет отправлена тренеру на подтверждение.</p>
          </div>
        </div>
        <form class="booking-form" id="booking-form">
          <div class="field">
            <label for="booking-trainer">Тренер</label>
            <select id="booking-trainer" name="trainerId" required>${trainerOptions}</select>
          </div>
          <div class="field">
            <label for="booking-date">Дата</label>
            <input id="booking-date" name="date" type="date" min="${localDateString(new Date())}" value="${clientBookingDate}" required>
          </div>
          <div class="booking-schedule">
            <h3 class="item-title">Расписание тренера</h3>
            <p class="item-meta">Занятые интервалы недоступны для выбора.</p>
            <div class="slot-grid" id="availability-slots" role="group" aria-label="Доступные интервалы тренировок"></div>
            <input id="booking-time" name="time" type="hidden">
            <p class="selected-slot-label" id="selected-slot-label" aria-live="polite"></p>
          </div>
          <button class="button form-submit" id="booking-submit" type="submit" ${trainingPackage.status !== "active" || !storageReady ? "disabled" : ""}>Отправить заявку</button>
        </form>
        ${trainingPackage.status === "awaiting_payment"
          ? '<p class="inline-status">Новый пакет появится после подтверждения оплаты тренером.</p>'
          : ""}
      </section>
      <div class="client-columns">
        <div class="stack">
          <section class="section-card" aria-labelledby="my-bookings-heading">
            <div class="section-heading">
              <div>
                <h2 id="my-bookings-heading">Мои записи</h2>
                <p class="section-description">Здесь отображается статус каждой заявки.</p>
              </div>
              <span class="count-badge">${bookings.length}</span>
            </div>
            <div class="item-list">${bookingItems}</div>
          </section>
          <section class="section-card" aria-labelledby="package-history-heading">
            <div class="section-heading">
              <div>
                <h2 id="package-history-heading">История пакетов</h2>
                <p class="section-description">Все пакеты сохраняются в вашем аккаунте.</p>
              </div>
            </div>
            <div class="package-history">${packageHistory}</div>
          </section>
        </div>
        <section class="section-card" aria-labelledby="workout-history-heading">
          <div class="section-heading">
            <div>
              <h2 id="workout-history-heading">История занятий</h2>
              <p class="section-description">Только проведённые и учтённые тренировки.</p>
            </div>
            <span class="count-badge">${workouts.length}</span>
          </div>
          <div class="item-list">${workoutItems}</div>
        </section>
      </div>`;
    renderClientAvailability(client);
  }

  function render() {
    const activeUser = domain.getUser(state, state.activeUserId);
    renderAccountControls(activeUser);

    if (activeUser.role === "trainer") {
      renderTrainer(domain.getTrainerForUser(state, activeUser));
    } else {
      renderClient(domain.getClientForUser(state, activeUser));
    }
  }

  function perform(action, successMessage) {
    try {
      if (!storageReady) throw new Error(storageError.textContent);
      const latestState = storage.load();
      const actionWithActor = action.userId
        ? action
        : { ...action, userId: state.activeUserId };
      const nextState = domain.reduce(latestState, actionWithActor);
      if (action.type !== "SWITCH_ACCOUNT") nextState.activeUserId = state.activeUserId;
      storage.save(nextState);
      state = nextState;
      notice.textContent = successMessage;
      notice.classList.remove("error");
      notice.hidden = false;
      render();
    } catch (error) {
      notice.textContent = error.message || "Не удалось выполнить действие.";
      notice.classList.add("error");
      notice.hidden = false;
    }
  }

  function switchRole(role) {
    const account = state.users.find((user) => user.role === role);
    if (!account) return;
    perform(
      { type: "SWITCH_ACCOUNT", userId: account.id },
      role === "trainer" ? "Открыта демонстрационная панель тренера." : "Открыта демонстрационная панель подопечного."
    );
  }

  document.addEventListener("click", (event) => {
    const roleButton = event.target.closest("[data-role]");
    if (roleButton) {
      switchRole(roleButton.dataset.role);
      return;
    }

    const timeSlot = event.target.closest("[data-slot-time]");
    if (timeSlot && !timeSlot.disabled) {
      const timeInput = document.querySelector("#booking-time");
      const activeUser = domain.getUser(state, state.activeUserId);
      timeInput.value = timeSlot.dataset.slotTime;
      renderClientAvailability(domain.getClientForUser(state, activeUser));
      return;
    }

    const actionButton = event.target.closest("[data-action]");
    if (!actionButton) return;

    if (actionButton.dataset.action === "update-booking") {
      const message = {
        confirmed: "Заявка подтверждена.",
        rejected: "Заявка отклонена.",
        completed: "Тренировка отмечена как завершённая. Счётчик обновлён.",
        cancelled: "Запись отменена."
      }[actionButton.dataset.status];
      perform({
        type: "UPDATE_BOOKING",
        bookingId: actionButton.dataset.bookingId,
        status: actionButton.dataset.status
      }, message);
    } else if (actionButton.dataset.action === "confirm-payment") {
      perform({
        type: "CONFIRM_PAYMENT",
        clientId: actionButton.dataset.clientId
      }, "Оплата подтверждена. Начат новый пакет из 10 тренировок.");
    }
  });

  accountSelect.addEventListener("change", () => {
    perform(
      { type: "SWITCH_ACCOUNT", userId: accountSelect.value },
      "Демонстрационный аккаунт переключён."
    );
  });

  document.addEventListener("change", (event) => {
    if (event.target.id === "trainer-schedule-date") {
      trainerScheduleDate = event.target.value;
      const schedule = document.querySelector("#trainer-schedule-grid");
      const activeUser = domain.getUser(state, state.activeUserId);
      const trainer = domain.getTrainerForUser(state, activeUser);
      schedule.innerHTML = renderTrainerSchedule(trainer.id, event.target.value);
      return;
    }

    if (["booking-date", "booking-trainer"].includes(event.target.id)) {
      if (event.target.id === "booking-date") clientBookingDate = event.target.value;
      else clientBookingTrainerId = event.target.value;
      const timeInput = document.querySelector("#booking-time");
      const activeUser = domain.getUser(state, state.activeUserId);
      timeInput.value = "";
      renderClientAvailability(domain.getClientForUser(state, activeUser));
    }
  });

  document.addEventListener("submit", (event) => {
    if (event.target.id !== "booking-form") return;
    event.preventDefault();
    const formData = new FormData(event.target);
    if (!formData.get("time")) {
      notice.textContent = "Сначала выберите свободный интервал.";
      notice.classList.add("error");
      notice.hidden = false;
      return;
    }
    perform({
      type: "CREATE_BOOKING",
      trainerId: formData.get("trainerId"),
      date: formData.get("date"),
      time: formData.get("time")
    }, "Заявка отправлена тренеру и ожидает подтверждения.");
  });

  render();
})();
