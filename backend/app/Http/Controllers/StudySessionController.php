<?php

namespace App\Http\Controllers;

use App\Http\Requests\RescheduleSessionRequest;
use App\Http\Resources\ExamResource;
use App\Http\Resources\StudySessionResource;
use App\Models\Exam;
use App\Models\StudySession;
use App\Services\StudySessionService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class StudySessionController extends Controller
{
    public function __construct(private StudySessionService $service)
    {
    }

    public function index(Request $request, Exam $exam)
    {
        Gate::authorize('view', $exam);

        $query = $exam->studySessions()->with('lesson');
        if ($request->filled('status')) {
            $query->where('status', $request->query('status'));
        }
        if ($request->filled('date')) {
            $query->whereDate('scheduled_date', $request->query('date'));
        }

        return StudySessionResource::collection(
            $query->orderBy('scheduled_date')->orderBy('start_time')->get()
        );
    }

    public function today(Exam $exam): JsonResponse
    {
        Gate::authorize('view', $exam);

        $date = Carbon::today()->toDateString();
        $sessions = $exam->studySessions()->with('lesson')
            ->whereDate('scheduled_date', $date)
            ->orderBy('start_time')
            ->get();

        return response()->json([
            'date' => $date,
            'sessions' => StudySessionResource::collection($sessions),
        ]);
    }

    public function complete(StudySession $studySession): JsonResponse
    {
        Gate::authorize('update', $studySession);

        return $this->respond($this->service->complete($studySession), 'Session completed.');
    }

    public function uncomplete(StudySession $studySession): JsonResponse
    {
        Gate::authorize('update', $studySession);

        return $this->respond($this->service->uncomplete($studySession), 'Session marked as pending again.');
    }

    public function miss(Request $request, StudySession $studySession): JsonResponse
    {
        Gate::authorize('update', $studySession);

        $redistribute = $request->boolean('redistribute');
        $session = $this->service->miss($studySession, $redistribute);
        $response = $this->respond($session, $redistribute && $session->status === 'Pending'
            ? 'Session marked as missed and moved to the next free slot.' : 'Session marked as missed.');

        if ($redistribute) {
            $data = $response->getData(true);
            $data['redistribution'] = $this->service->lastRedistribution;
            $response->setData($data);
        }

        return $response;
    }

    public function lock(StudySession $studySession): JsonResponse
    {
        Gate::authorize('update', $studySession);
        $studySession->update(['is_locked' => true]);

        return $this->respond($studySession->refresh(), 'Session locked.');
    }

    public function unlock(StudySession $studySession): JsonResponse
    {
        Gate::authorize('update', $studySession);
        $studySession->update(['is_locked' => false]);

        return $this->respond($studySession->refresh(), 'Session unlocked.');
    }

    public function reschedule(RescheduleSessionRequest $request, StudySession $studySession): JsonResponse
    {
        Gate::authorize('update', $studySession);

        return $this->respond(
            $this->service->reschedule($studySession, $request->validated()),
            'Session rescheduled.'
        );
    }

    private function respond(StudySession $session, string $message): JsonResponse
    {
        return response()->json([
            'message' => $message,
            'session' => new StudySessionResource($session->load('lesson')),
            'exam' => ExamResource::fresh($session->exam),
        ]);
    }
}
