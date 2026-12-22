namespace DevManagement.Domain.Enums;

public enum ProjectRole { TeamLead = 1, Developer = 2, Tester = 3, DevOps = 4, Member = 5 }

public enum ProjectStatus { Active = 1, OnHold = 2, Completed = 3, Archived = 4 }

public enum TaskItemStatus { Assigned = 1, Development = 2, Done = 3, Testing = 4, ReDevelopment = 5, Finished = 6 }

public enum TaskPriority { Low = 1, Medium = 2, High = 3, Critical = 4 }

public enum TaskType { Feature = 1, Bug = 2, Improvement = 3, Research = 4 }

public enum TaskCommentType { Comment = 1, TestReview = 2 }

public enum ConversationType { Direct = 1, Group = 2 }

public enum NotificationType { Info = 1, Task = 2, Chat = 3, Project = 4 }
