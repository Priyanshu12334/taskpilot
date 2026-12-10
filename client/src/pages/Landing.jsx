import React, { useState, useEffect } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, ChevronDown, Sparkles, Check, ArrowDown } from 'lucide-react';
import { FaGithub, FaGlobe, FaLinkedin } from 'react-icons/fa';
import { MdEmail } from 'react-icons/md';
import { useAuth } from '../context/AuthContext';
import clsx from 'clsx';
import RoleBadge from '../components/RoleBadge';
import { startLocalDemo } from '../utils/demoSession';

export default function Landing() {
  const { isAuthenticated, startDemoSession } = useAuth();
  const navigate = useNavigate();
  const [openFaq, setOpenFaq] = useState(null);
  const handleDemoLogin = (role) => {
    const demoUser = startLocalDemo(role);
    startDemoSession(demoUser);
    navigate('/dashboard', { replace: true });
  };

  // Hide browser scrollbar on landing page while keeping vertical scrolling functional
  useEffect(() => {
    document.documentElement.classList.add('no-scrollbar');
    document.body.classList.add('no-scrollbar');

    const revealItems = document.querySelectorAll('[data-reveal]');
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      {
        threshold: 0.12,
        rootMargin: '0px 0px -40px 0px',
      }
    );

    revealItems.forEach((item) => {
      const delay = Number(item.dataset.delay || 0);
      item.style.transitionDelay = `${delay}ms`;
      observer.observe(item);
    });

    return () => {
      document.documentElement.classList.remove('no-scrollbar');
      document.body.classList.remove('no-scrollbar');
      revealItems.forEach((item) => observer.unobserve(item));
      observer.disconnect();
    };
  }, []);

  // Redirect authenticated users immediately without rendering landing UI.
  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const landingFaqs = [
    {
      q: "What is TaskPilot?",
      a: "TaskPilot is a task management and team collaboration platform designed to help teams organize and track their work. Admins can create, assign, and manage tasks, while Members can view and update their assigned tasks."
    },
    {
      q: "How do I get access to TaskPilot?",
      a: "New users can sign up and wait for an Admin to approve their account before receiving Member access."
    },
    {
      q: "Who can create and assign tasks?",
      a: "Admins can create tasks and assign them to team members. Members can view and manage the tasks assigned to them according to their permissions."
    },
    {
      q: "Can team members communicate with each other?",
      a: "Yes. TaskPilot includes Team Chat for real-time communication between team members."
    },
    {
      q: "How do task notifications work?",
      a: "Members receive notifications when tasks are assigned to them and for other important task-related activities."
    },
    {
      q: "Can I set a due date for a task?",
      a: "Yes. Admins can set due dates while creating or managing tasks so team members can track deadlines."
    },
    {
      q: "Can I track task progress?",
      a: "Yes. TaskPilot provides task statuses such as Pending, In Progress, Completed, and Overdue to help teams monitor progress."
    },
    {
      q: "What happens if my account is still pending?",
      a: "Your account needs Admin approval before you can access Member features. You can contact support if you need assistance."
    },
    {
      q: "Can I contact support if I face an issue?",
      a: "Yes. Use the Contact Us / Support section to submit your query, technical issue, or feedback."
    },
    {
      q: "Is TaskPilot suitable for teams?",
      a: "Yes. TaskPilot is designed to help teams manage tasks, assignments, deadlines, communication, and overall productivity from one platform."
    }
  ];

  return (
    <div className="min-h-screen bg-slate-900 text-white relative font-sans flex flex-col justify-between no-scrollbar overflow-x-clip">

      {/* Subtle Green Ambient Glows - Top-Left & Bottom-Right */}
      <div className="pointer-events-none fixed -top-32 -left-32 w-80 sm:w-[480px] h-80 sm:h-[480px] bg-emerald-500/10 rounded-full blur-3xl z-0" />
      <div className="pointer-events-none fixed -bottom-32 -right-32 w-80 sm:w-[480px] h-80 sm:h-[480px] bg-emerald-500/10 rounded-full blur-3xl z-0" />

      {/* Full-Width Sticky Navbar */}
      <header className="sticky top-0 inset-x-0 z-50 w-full bg-gradient-to-b from-slate-900 via-slate-900/95 to-slate-900/0 backdrop-blur-sm">
        <nav className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-4 sm:py-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span aria-hidden="true" className="hidden lg:inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#262626] to-[#121212] border border-slate-400/25 shadow-sm shadow-emerald-950/50 text-base font-extrabold tracking-tighter leading-none select-none">
              <span className="text-white">T</span><span className="text-emerald-400">P</span>
            </span>
            <h2 className="text-xl font-semibold sm:text-2xl tracking-tight text-white">Task<span className="font-bold text-emerald-500">Pilot</span></h2>
          </div>
          <div className="flex items-center gap-4">
            <Link to="/login" className="text-sm font-medium text-slate-300 hover:text-white transition-colors">
              Login
            </Link>
            <Link to="/register" className="text-xs sm:text-sm font-medium bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 sm:px-5 sm:py-2.5 rounded-lg transition-all shadow-md hover:shadow-emerald-500/25">
              Sign Up
            </Link>
          </div>
        </nav>
      </header>

      {/* Page Content Container */}
      <div className="max-w-7xl mx-auto w-full flex-1">

        {/* Minimal High Conversion Hero Section */}
        <main className="relative z-10 flex flex-col items-center justify-center pt-14 sm:pt-20 px-4 sm:px-6 text-center pb-8 sm:pb-12">
          <h1
            className="reveal-item text-[28px] sm:text-5xl md:text-6xl font-extrabold tracking-tight max-w-4xl leading-tight sm:leading-[1.1] mb-3 text-center"
            data-reveal
          >
            <span className="block">Manage Tasks with Full</span>
            <span className="mt-2 block">
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-600 to-emerald-500">
                Control
              </span>{' '}
              &{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-600 to-emerald-500">
                Team Visibility
              </span>
            </span>
          </h1>

          <p
            className="reveal-item text-sm sm:text-lg text-slate-400 max-w-2xl mb-8 sm:mb-10 leading-relaxed px-2 sm:px-0"
            data-reveal
            data-delay="80"
          >
            Create and assign tasks, manage deadlines, track progress, and keep your entire team aligned with real-time updates.
          </p>

          <div
            className="reveal-item flex w-full flex-col items-center justify-center gap-3 mt-1 drop-shadow-xl"
            data-reveal
            data-delay="140"
          >
            <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link to="/register" className="inline-flex items-center justify-center gap-2 rounded-full border-0 ring-0 outline-none overflow-hidden bg-gradient-to-b from-[#2A2D32] to-[#141619] hover:from-[#34383E] hover:to-[#1A1D21] px-5 py-2.5 text-xs font-semibold text-white transition-all active:scale-95 sm:px-6 sm:py-3 sm:text-base shrink-0">
                Get Started
                <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 opacity-80" />
              </Link>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => handleDemoLogin('admin')}
                  className="inline-flex items-center justify-center rounded-full !border-emerald-700 !bg-emerald-700 px-4 py-2.5 text-xs font-semibold !text-white transition-all hover:!bg-emerald-800 active:scale-95 sm:px-5 sm:py-3 shrink-0"
                >
                  Demo Admin
                </button>
                <button
                  onClick={() => handleDemoLogin('member')}
                  style={{ backgroundColor: '#2563eb' }}
                  className="inline-flex items-center justify-center rounded-full !border-blue-700 !bg-blue-700 px-4 py-2.5 text-xs font-semibold !text-white outline-none ring-0 transition-colors duration-200 hover:!bg-blue-800 hover:!border-blue-700 focus-visible:!bg-blue-700 focus-visible:!border-blue-700 focus-visible:!text-white focus-visible:outline-none focus-visible:ring-0 active:scale-95 sm:px-5 sm:py-3 shrink-0"
                >
                  Demo Member
                </button>
              </div>
            </div>
          </div>
        </main>

        {/* How TaskPilot Works Section - Vertical Zig-Zag SaaS Layout */}
        <section id="features" className="relative z-10 pt-4 sm:pt-6 pb-16 sm:pb-24 px-4 sm:px-8 max-w-7xl mx-auto">
          {/* Section Header */}
          <div className="reveal-item text-center max-w-3xl mx-auto mb-10 sm:mb-14" data-reveal data-delay="90">
            <h2 className="text-2xl sm:text-4xl md:text-5xl font-extrabold text-white tracking-tight mb-3">
              How Task<span className="text-emerald-500">Pilot</span> Works
            </h2>
            <p className="text-sm sm:text-base text-slate-400 font-sans max-w-3xl mx-auto leading-relaxed">
              Learn how TaskPilot streamlines task assignment, execution, and account approvals across your team.
            </p>
          </div>

          <div className="space-y-8 sm:space-y-12 max-w-5xl mx-auto px-0 sm:px-4 lg:px-8">

            {/* 1. ADMIN (Green Accent) - Image on Left, Content on Right */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-center">
              {/* Image Container (Left) */}
              <div className="lg:col-span-5 relative group" data-delay="50">
                <div className="absolute -inset-2 bg-gradient-to-r from-emerald-500/15 via-emerald-500/5 to-transparent rounded-2xl blur-xl pointer-events-none opacity-80 group-hover:opacity-100 transition-opacity" />
                <div className="relative p-2 sm:p-2.5 bg-slate-800/40 border border-slate-700/70 hover:border-emerald-500/40 rounded-2xl backdrop-blur-md shadow-2xl transition-all duration-300">
                  <div className="relative overflow-hidden rounded-xl h-[200px] sm:h-[250px] lg:h-[280px] bg-slate-900">
                    <img
                      src="/images/how-admin.jpg"
                      alt="Admin directing strategic operations and monitoring team"
                      className="w-full h-full object-cover object-center"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent pointer-events-none" />
                  </div>
                </div>
              </div>

              {/* Content (Right) */}
              <div className="reveal-item lg:col-span-7 flex flex-col justify-center lg:pl-4" data-reveal data-delay="110">
                <RoleBadge role="admin" size="md" className="mb-2.5 w-fit" />
                <h3 className="text-lg sm:text-2xl font-bold text-white mb-2 tracking-tight leading-snug">
                  Approve users, create and assign tasks, monitor the team
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mb-4">
                  Administrators have full visibility over the workspace. Review registrations, assign tasks with due dates, and monitor team performance with live activity tracking.
                </p>
                <div className="space-y-2 sm:space-y-2.5 text-xs sm:text-sm">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-[5px] w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                    <p className="text-slate-300 leading-snug">
                      <strong className="text-white font-semibold">User Approvals:</strong> Review pending registrations and grant Member or Admin privileges.
                    </p>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="mt-[5px] w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                    <p className="text-slate-300 leading-snug">
                      <strong className="text-white font-semibold">Task Assignment:</strong> Create tasks with AI assistance, set priorities, and assign directly to members.
                    </p>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="mt-[5px] w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                    <p className="text-slate-300 leading-snug">
                      <strong className="text-white font-semibold">Team Monitoring:</strong> Track real-time progress, overdue tasks, and complete activity history logs.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Workflow Connector: Admin → Member */}
            <div className="flex flex-col items-center justify-center py-2 select-none">
              <div className="w-px h-6 sm:h-8 bg-gradient-to-b from-emerald-500/60 via-slate-600 to-sky-500/60" />
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] sm:text-xs font-semibold tracking-wider uppercase bg-slate-800/90 border border-slate-700/80 text-slate-300 my-1 shadow-lg backdrop-blur-md">
                <ArrowDown className="w-3 h-3 text-emerald-400" />
                <span>Task Assignment &amp; Execution</span>
              </div>
              <div className="w-px h-6 sm:h-8 bg-gradient-to-b from-sky-500/60 to-sky-500/20" />
            </div>

            {/* 2. MEMBER (Blue Accent) - Content on Left, Image on Right (Mobile: Image on Top) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-center">
              {/* Content (Left on desktop, Bottom on mobile) */}
              <div className="reveal-item order-2 lg:order-1 lg:col-span-7 flex flex-col justify-center lg:pr-4" data-reveal data-delay="110">
                <RoleBadge role="member" size="md" className="mb-2.5 w-fit" />
                <h3 className="text-lg sm:text-2xl font-bold text-white mb-2 tracking-tight leading-snug">
                  View assigned tasks, update progress, complete tasks and collaborate
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mb-4">
                  Members enjoy a focused workspace to view tasks assigned to them, update statuses in real time, and collaborate seamlessly with team chat.
                </p>
                <div className="space-y-2 sm:space-y-2.5 text-xs sm:text-sm">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-[5px] w-2 h-2 rounded-full bg-sky-400 shrink-0" />
                    <p className="text-slate-300 leading-snug">
                      <strong className="text-white font-semibold">Assigned Tasks:</strong> Access your personal task queue with clear deadlines and priority labels.
                    </p>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="mt-[5px] w-2 h-2 rounded-full bg-sky-400 shrink-0" />
                    <p className="text-slate-300 leading-snug">
                      <strong className="text-white font-semibold">Status Updates:</strong> Move tasks smoothly from Pending to In Progress and Completed with live sync.
                    </p>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="mt-[5px] w-2 h-2 rounded-full bg-sky-400 shrink-0" />
                    <p className="text-slate-300 leading-snug">
                      <strong className="text-white font-semibold">Team Chat:</strong> Exchange instant messages with colleagues to coordinate and resolve blockers quickly.
                    </p>
                  </div>
                </div>
              </div>

              {/* Image Container (Right on desktop, Top on mobile) */}
              <div className="order-1 lg:order-2 lg:col-span-5 relative group" data-delay="50">
                <div className="absolute -inset-2 bg-gradient-to-r from-transparent via-sky-500/10 to-sky-500/15 rounded-2xl blur-xl pointer-events-none opacity-80 group-hover:opacity-100 transition-opacity" />
                <div className="relative p-2 sm:p-2.5 bg-slate-800/40 border border-slate-700/70 hover:border-sky-500/40 rounded-2xl backdrop-blur-md shadow-2xl transition-all duration-300">
                  <div className="relative overflow-hidden rounded-xl h-[200px] sm:h-[250px] lg:h-[280px] bg-slate-900">
                    <img
                      src="/images/how-member.jpg"
                      alt="Team members collaborating and completing tasks together"
                      className="w-full h-full object-cover object-center"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent pointer-events-none" />
                  </div>
                </div>
              </div>
            </div>

            {/* Workflow Connector: Member → Pending User */}
            <div className="flex flex-col items-center justify-center py-2 select-none">
              <div className="w-px h-6 sm:h-8 bg-gradient-to-b from-sky-500/60 via-slate-600 to-amber-500/60" />
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] sm:text-xs font-semibold tracking-wider uppercase bg-slate-800/90 border border-slate-700/80 text-slate-300 my-1 shadow-lg backdrop-blur-md">
                <ArrowDown className="w-3 h-3 text-sky-400" />
                <span>Onboarding &amp; Approval</span>
              </div>
              <div className="w-px h-6 sm:h-8 bg-gradient-to-b from-amber-500/60 to-amber-500/20" />
            </div>

            {/* 3. PENDING USER (Orange Accent) - Image on Left, Content on Right */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-center">
              {/* Image Container (Left) */}
              <div className="lg:col-span-5 relative group" data-delay="50">
                <div className="absolute -inset-2 bg-gradient-to-r from-amber-500/15 via-orange-500/5 to-transparent rounded-2xl blur-xl pointer-events-none opacity-80 group-hover:opacity-100 transition-opacity" />
                <div className="relative p-2 sm:p-2.5 bg-slate-800/40 border border-slate-700/70 hover:border-amber-500/40 rounded-2xl backdrop-blur-md shadow-2xl transition-all duration-300">
                  <div className="relative overflow-hidden rounded-xl h-[200px] sm:h-[250px] lg:h-[280px] bg-slate-900">
                    <img
                      src="/images/how-pending.jpg"
                      alt="New professional registering and awaiting admin approval"
                      className="w-full h-full object-cover object-center"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent pointer-events-none" />
                  </div>
                </div>
              </div>

              {/* Content (Right) */}
              <div className="reveal-item lg:col-span-7 flex flex-col justify-center lg:pl-4" data-reveal data-delay="110">
                <RoleBadge role="simpleUser" size="md" className="mb-2.5 w-fit" />
                <h3 className="text-lg sm:text-2xl font-bold text-white mb-2 tracking-tight leading-snug">
                  Register, wait for admin approval, then access TaskPilot
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mb-4">
                  New users can sign up in seconds. Accounts are safely held in a review queue until an administrator approves access to the team workspace.
                </p>
                <div className="space-y-2 sm:space-y-2.5 text-xs sm:text-sm">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-[5px] w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                    <p className="text-slate-300 leading-snug">
                      <strong className="text-white font-semibold">Quick Sign-Up:</strong> Register securely with your name, email, and password in moments.
                    </p>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="mt-[5px] w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                    <p className="text-slate-300 leading-snug">
                      <strong className="text-white font-semibold">Admin Review:</strong> Your account waits securely in the pending queue awaiting administrator review.
                    </p>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="mt-[5px] w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                    <p className="text-slate-300 leading-snug">
                      <strong className="text-white font-semibold">Instant Access:</strong> Once approved, full Member or Admin permissions are activated automatically.
                    </p>
                  </div>
                </div>
              </div>
            </div>

          </div>
        </section>

        {/* Frequently Asked Questions Section */}
        <section id="faq" className="relative z-10 py-16 px-4 sm:px-12 border-t border-slate-700/60 bg-slate-900/60 backdrop-blur-md rounded-3xl mb-16 mx-4 sm:mx-8 shadow-2xl">
          <div className="max-w-3xl mx-auto">
            <div className="reveal-item text-center mb-12" data-reveal data-delay="80">
              <h2 className="text-2xl sm:text-4xl font-extrabold text-emerald-500 tracking-tight mb-3">
                Frequently Asked Questions
              </h2>
              <p className="text-sm sm:text-base text-slate-400 font-medium">
                Everything you need to know about TaskPilot and how it helps your team.
              </p>
            </div>

            <div className="space-y-3">
              {landingFaqs.map((faq, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div
                    key={idx}
                    className="reveal-item border border-slate-700/60 rounded-2xl overflow-hidden bg-slate-800/40 backdrop-blur-sm transition-colors"
                    data-reveal
                    data-delay={idx * 70}
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full p-4 sm:p-5 text-left flex items-center justify-between gap-4 font-semibold text-slate-200 hover:text-white text-sm sm:text-base transition-colors"
                    >
                      <span className="leading-snug">{faq.q}</span>
                      <ChevronDown
                        className={clsx(
                          'w-4 h-4 shrink-0 text-slate-400 transition-transform duration-200',
                          isOpen && 'rotate-180 text-emerald-400'
                        )}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-4 pb-5 sm:px-5 text-sm text-slate-300 font-medium leading-relaxed border-t border-slate-700/40 pt-3">
                        {faq.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* Footer */}
      <footer className="relative z-10 w-full max-w-full overflow-x-hidden border-t border-slate-800/80 bg-slate-900/90 text-slate-400 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-8">
          <div className="flex flex-col items-center justify-between gap-6 text-center lg:flex-row lg:text-left">
            <div className="flex min-w-0 flex-col items-center gap-2 sm:flex-row lg:items-center">
              <div className="flex items-center gap-2">
                <span aria-hidden="true" className="inline-flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#262626] to-[#121212] border border-slate-400/25 shadow-sm shadow-emerald-950/50 text-xs sm:text-sm font-extrabold tracking-tighter leading-none select-none">
                  <span className="text-white">T</span><span className="text-emerald-400">P</span>
                </span>
                <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap">
                  Task<span className="font-bold text-emerald-500">Pilot</span>
                </span>
              </div>
              <p className="text-xs text-slate-400 sm:ml-2">Plan smarter. Ship faster.</p>
            </div>

            <nav aria-label="Footer" className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm">
              <a href="#features" className="transition-colors duration-200 hover:text-emerald-400">Features</a>
              <a href="#faq" className="transition-colors duration-200 hover:text-emerald-400">FAQ</a>
              <Link to="/login" className="transition-colors duration-200 hover:text-emerald-400">Login</Link>
              <Link to="/register" className="transition-colors duration-200 hover:text-emerald-400">Sign up</Link>
            </nav>

            <div className="flex items-center justify-center gap-2">
              <a
                href="https://github.com/Priyanshu12334"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="GitHub"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors duration-200 hover:bg-white/5 hover:text-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <FaGithub size={21} aria-hidden="true" />
              </a>
              <a
                href="https://www.linkedin.com/in/priyanshu-suyal-5732b224a"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="LinkedIn"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors duration-200 hover:bg-white/5 hover:text-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <FaLinkedin size={21} aria-hidden="true" />
              </a>
              <a
                href="mailto:suyalpriyanshu2@gmail.com"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Email"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors duration-200 hover:bg-white/5 hover:text-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <MdEmail size={21} aria-hidden="true" />
              </a>
              <a
                href="https://portfolio-ten-blond-87.vercel.app"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Portfolio"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors duration-200 hover:bg-white/5 hover:text-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <FaGlobe size={21} aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="mt-6 flex flex-col items-center gap-2 border-t border-slate-800/70 pt-4 text-center text-xs text-slate-500 sm:flex-row sm:justify-between">
            <p>Built by Priyanshu Suyal</p>
            <p>© {new Date().getFullYear()} TaskPilot. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
