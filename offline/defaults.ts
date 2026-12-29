import type { Schedule } from '../shared/types';

export function defaultSchedule(): Schedule {
  const start = new Date();
  start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    meta: {
      school: '西北工业大学', term: '我的课表', daysPerWeek: 7, nodesPerDay: 13,
      startDate: [start.getFullYear(),pad(start.getMonth()+1),pad(start.getDate())].join('-'),
      totalWeeks: 17, creditCap: 30, willingBudget: 150
    },
    nodeTimes: [
      ['08:30','09:15'],['09:25','10:10'],['10:30','11:15'],['11:25','12:10'],
      ['12:20','13:05'],['13:05','13:50'],['14:00','14:45'],['14:55','15:50'],
      ['16:00','16:45'],['16:55','17:40'],['19:00','19:45'],['19:55','20:40'],['20:40','21:25']
    ].map(([start,end],i)=>({node:i+1,start,end})),
    teacherRatings: [], courses: []
  };
}
